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
const dayOf = v => { const s = typeof v === 'string' ? v.trim().slice(0, 10) : ''; return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s ? s : null; };

// The only fields a shopper can set, matching the EXEQRA Users collection. Anything else in the request (firebase_uid, email, referral_code) is ignored.
export function readDetails(body) {
  const values = {}, errors = {};
  for (const [key, max, label] of [['full_name', 100, 'name'], ['phone', 24, 'phone number'], ['default_pincode', 6, 'PIN code'], ['birthday', 10, 'birthday']]) {
    if (body[key] === undefined || body[key] === null) continue;
    if (typeof body[key] !== 'string') { errors[key] = 'Enter your ' + label + ' as text.'; continue; }
    const v = tidy(body[key]);
    if (key === 'phone' && v) { const phone = cleanPhone(v); phone ? values.phone = phone : errors.phone = 'Enter a 10-digit mobile number, or start with + and the country code.'; }
    else if (key === 'default_pincode' && v && !/^[1-9]\d{5}$/.test(v)) errors.default_pincode = 'Enter a 6-digit PIN code.';
    else if (key === 'birthday' && v && (!dayOf(v) || v > new Date().toISOString().slice(0, 10) || v < '1900-01-01')) errors.birthday = 'Enter your birthday as a date, like 1998-04-23.';
    else if (v.length > max && key !== 'default_pincode') errors[key] = 'Keep your ' + label + ' under ' + max + ' characters.';
    else values[key] = v;
  }
  if (Object.keys(errors).length) throw new HttpError(400, 'check_fields', 'Check the marked fields.', errors);
  return values;
}

const show = ({ data: d }) => ({
  user_id: d.firebase_uid || '',
  firebase_uid: d.firebase_uid || '',
  full_name: d.full_name || '',
  display_name: d.display_name || '',
  email: d.email || '',
  phone: d.phone || '',
  default_pincode: d.default_pincode || '',
  birthday: d.birthday ? String(d.birthday).slice(0, 10) : '',
  referral_code: d.referral_code || ''
});

async function own(db, uid) {
  const found = await db.list('users', { firebase_uid: uid });
  if (!found) throw new HttpError(503, 'not_open', 'Accounts aren’t open yet.');
  return found[0];
}

// One change at a time for each shopper on this copy of the server.
const turns = new Map();
function inTurn(uid, work) {
  const mine = (turns.get(uid) || Promise.resolve()).catch(() => {}).then(work);
  turns.set(uid, mine);
  return mine.finally(() => { if (turns.get(uid) === mine) turns.delete(uid); });
}
const filled = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
const stamp = () => new Date().toISOString();

// Makes the shopper's Users record the first time, through the Users Collection Ingest (upsert by firebase_uid).
// Later it only fills gaps, so it never undoes an edit the shopper made.
export const ensureUser = (db, auth, details = {}) => inTurn(auth.uid, async () => {
  const first = filled({ full_name: details.full_name || tidy(auth.name || '').slice(0, 100), phone: details.phone || (auth.phone_number && cleanPhone(auth.phone_number)) || '', default_pincode: details.default_pincode, birthday: details.birthday });
  const record = await own(db, auth.uid);
  if (!record) {
    const now = stamp();
    await db.upsertUser({ firebase_uid: auth.uid, ...first, ...filled({ email: auth.email, display_name: tidy(auth.name || '').slice(0, 100) }), created_at: now, updated_at: now });
  } else {
    const changes = Object.fromEntries(Object.entries(first).filter(([k]) => !record.data[k]));
    if (auth.email && auth.email !== record.data.email) changes.email = auth.email;
    if (!Object.keys(changes).length) return record;
    await db.upsertUser({ firebase_uid: auth.uid, ...changes, updated_at: stamp() });
  }
  return (await own(db, auth.uid)) || record || { data: { firebase_uid: auth.uid, ...first } };
});

const amount = v => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? 0 : Number(v);
const round = n => Math.round(n * 100) / 100;

// Store credit: ACTIVE entries that haven't expired make the balance; PENDING entries are still on their way.
export function walletOf(entries, now = Date.now()) {
  const rows = (entries || []).map(e => e.data || e);
  const expired = e => e.expires_at && Date.parse(e.expires_at) <= now;
  const status = e => String(e.status || '').trim().toUpperCase();
  const balanceInr = rows.filter(e => status(e) === 'ACTIVE' && !expired(e)).reduce((sum, e) => sum + amount(e.amount_inr), 0);
  const pendingInr = rows.filter(e => status(e) === 'PENDING').reduce((sum, e) => sum + amount(e.amount_inr), 0);
  const shown = rows.map(e => ({
    entry_id: e.entry_id || '',
    amount_inr: amount(e.amount_inr),
    entry_type: e.entry_type || '',
    status: status(e) === 'ACTIVE' && expired(e) ? 'EXPIRED' : status(e),
    description: e.description || '',
    expires_at: e.expires_at || '',
    created_at: e.created_at || ''
  })).sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));
  return { balanceInr: round(balanceInr), pendingInr: round(pendingInr), entries: shown };
}

// The wallet, or undefined when EXEQRA has no Store Credit Ledger collection yet (the page then keeps "Opening soon").
async function walletFor(db, uid) {
  const entries = await db.listLedger(uid);
  return entries ? walletOf(entries) : undefined;
}
const withWallet = async (db, uid, profile) => { const wallet = await walletFor(db, uid); return { profile, ...(wallet && { wallet }) }; };

export async function sync({ db, auth, request }) {
  const record = await ensureUser(db, auth, readDetails(await readJSON(request)));
  return { status: 200, body: await withWallet(db, auth.uid, show(record)) };
}
export async function read({ db, auth }) {
  const record = await own(db, auth.uid);
  if (!record) throw new HttpError(404, 'no_profile', 'You don’t have a profile yet.');
  return { status: 200, body: await withWallet(db, auth.uid, show(record)) };
}
export async function edit({ db, auth, request }) {
  const changes = readDetails(await readJSON(request));
  if (!Object.keys(changes).length) throw new HttpError(400, 'nothing', 'There’s nothing to save.');
  await ensureUser(db, auth);
  const record = await inTurn(auth.uid, async () => {
    await db.upsertUser({ firebase_uid: auth.uid, ...changes, updated_at: stamp() });
    return own(db, auth.uid);
  });
  return { status: 200, body: await withWallet(db, auth.uid, show(record || { data: { firebase_uid: auth.uid, ...changes } })) };
}
