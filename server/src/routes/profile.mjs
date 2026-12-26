import { ExeqraError } from '../exeqraAdmin.mjs';
import { HttpError, readJSON } from '../http.mjs';

// Accepts Indian numbers typed any usual way, and numbers from other countries that start with +.
export function cleanPhone(value) {
  const v = value.trim(), digits = v.replace(/\D/g, '');
  if (!/^\+?[\d\s().-]+$/.test(v)) return null;
  const local = v.startsWith('+') ? (/^91\d{10}$/.test(digits) ? digits.slice(2) : '') : digits.replace(/^(?:0|91)(?=\d{10}$)/, '');
  if (/^[6-9]\d{9}$/.test(local)) return '+91' + local;
  return v.startsWith('+') && !digits.startsWith('91') && /^[1-9]\d{7,14}$/.test(digits) ? '+' + digits : null;
}

const tidy = (v, lines) => v.replace(/\r\n?/g, '\n').replace(lines ? /[^\P{Cc}\n]/gu : /\p{Cc}/gu, ' ').trim();
// The only three fields a shopper can set. Anything else in the request (user_id, email, status) is ignored.
export function readDetails(body) {
  const values = {}, errors = {};
  for (const [key, max, label] of [['full_name', 100, 'name'], ['phone', 24, 'phone number'], ['default_shipping_address', 500, 'address']]) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== 'string') { errors[key] = 'Enter your ' + label + ' as text.'; continue; }
    const v = tidy(body[key], key === 'default_shipping_address');
    if (v.length > max) errors[key] = 'Keep your ' + label + ' under ' + max + ' characters.';
    else if (key === 'phone' && v) { const phone = cleanPhone(v); phone ? values.phone = phone : errors.phone = 'Enter a 10-digit mobile number, or start with + and the country code.'; } else values[key] = v;
  }
  if (Object.keys(errors).length) throw new HttpError(400, 'check_fields', 'Check the marked fields.', errors);
  return values;
}

const show = ({ data: d }) => ({ user_id: d.user_id, full_name: d.full_name || '', email: d.email || '', phone: d.phone || '', default_shipping_address: d.default_shipping_address || '', status: d.status || 'ACTIVE' });

async function own(db, uid) {
  const found = await db.list('users', { user_id: uid });
  if (!found) throw new HttpError(503, 'not_open', 'Accounts aren’t open yet.');
  if (found[0]?.data.status && found[0].data.status !== 'ACTIVE') throw new HttpError(403, 'inactive', 'This account isn’t active. Message us on WhatsApp for help.');
  return found[0];
}

// One change at a time for each shopper, because EXEQRA saves whole records.
const turns = new Map();
function inTurn(uid, work) {
  const mine = (turns.get(uid) || Promise.resolve()).catch(() => {}).then(work);
  turns.set(uid, mine);
  return mine.finally(() => { if (turns.get(uid) === mine) turns.delete(uid); });
}
const filled = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v));

// Makes the shopper's record the first time. Later it only fills gaps, so it never undoes an edit or a status staff have set.
export const ensureUser = (db, auth, details = {}) => inTurn(auth.uid, async () => {
  const first = filled({ full_name: details.full_name || tidy(auth.name).slice(0, 100), phone: details.phone || auth.phone_number, default_shipping_address: details.default_shipping_address });
  let record = await own(db, auth.uid);
  if (!record) {
    try { return await db.create('users', { user_id: auth.uid, ...first, ...filled({ email: auth.email }), status: 'ACTIVE' }); } catch (e) {
      if (!(e instanceof ExeqraError) || e.status !== 409) throw e;
      record = await own(db, auth.uid); // another copy of the server got there first
      if (!record) throw new HttpError(409, 'email_in_use', 'This email is already on another Relicz99 account. Message us on WhatsApp and we’ll sort it out.');
    }
  }
  const changes = Object.fromEntries(Object.entries(first).filter(([k]) => !record.data[k]));
  if (auth.email && auth.email !== record.data.email) changes.email = auth.email;
  if (!Object.keys(changes).length) return record;
  try { return await db.update('users', record, changes); } catch (e) {
    if (e.status !== 409 || !changes.email) throw e;
    const { email, ...rest } = changes; // someone else has this email: keep the old one
    return Object.keys(rest).length ? db.update('users', record, rest) : record;
  }
});

export async function sync({ db, auth, request }) {
  return { status: 200, body: { profile: show(await ensureUser(db, auth, readDetails(await readJSON(request)))) } };
}
export async function read({ db, auth }) {
  const record = await own(db, auth.uid);
  if (!record) throw new HttpError(404, 'no_profile', 'You don’t have a profile yet.');
  return { status: 200, body: { profile: show(record) } };
}
export async function edit({ db, auth, request }) {
  const changes = readDetails(await readJSON(request));
  if (!Object.keys(changes).length) throw new HttpError(400, 'nothing', 'There’s nothing to save.');
  await ensureUser(db, auth);
  const record = await inTurn(auth.uid, async () => db.update('users', await own(db, auth.uid), changes));
  return { status: 200, body: { profile: show(record) } };
}
