import { HttpError, readJSON } from '@/lib/http';
import type { ExeqraDb, ExeqraRecord } from '@/lib/exeqra-records';
import type { AuthUser } from '@/lib/auth';

export function cleanPhone(value: string): string | null {
  const v = value.trim();
  const digits = v.replace(/\D/g, '');
  if (!/^\+?[\d\s().-]+$/.test(v)) return null;
  const local = v.startsWith('+')
    ? /^91\d{10}$/.test(digits)
      ? digits.slice(2)
      : ''
    : digits.replace(/^(?:0|91)(?=\d{10}$)/, '');
  if (/^[6-9]\d{9}$/.test(local)) return '+91' + local;
  return v.startsWith('+') && !digits.startsWith('91') && /^[1-9]\d{7,14}$/.test(digits)
    ? '+' + digits
    : null;
}

const tidy = (v: string, lines?: boolean) =>
  v
    .replace(/\r\n?/g, '\n')
    .replace(lines ? /[^\P{Cc}\n]/gu : /\p{Cc}/gu, ' ')
    .trim();
const dayOf = (v: unknown) => {
  const s = typeof v === 'string' ? v.trim().slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    !Number.isNaN(Date.parse(s + 'T00:00:00Z')) &&
    new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s
    ? s
    : null;
};

export function readDetails(body: Record<string, unknown>) {
  const values: Record<string, string> = {};
  const errors: Record<string, string> = {};
  for (const [key, max, label] of [
    ['full_name', 100, 'name'],
    ['phone', 24, 'phone number'],
    ['default_pincode', 6, 'PIN code'],
    ['birthday', 10, 'birthday'],
  ] as const) {
    if (body[key] === undefined || body[key] === null) continue;
    if (typeof body[key] !== 'string') {
      errors[key] = 'Enter your ' + label + ' as text.';
      continue;
    }
    const v = tidy(body[key]);
    if (key === 'phone' && v) {
      const phone = cleanPhone(v);
      phone ? (values.phone = phone) : (errors.phone = 'Enter a 10-digit mobile number, or start with + and the country code.');
    } else if (key === 'default_pincode' && v && !/^[1-9]\d{5}$/.test(v)) {
      errors.default_pincode = 'Enter a 6-digit PIN code.';
    } else if (
      key === 'birthday' &&
      v &&
      (!dayOf(v) || v > new Date().toISOString().slice(0, 10) || v < '1900-01-01')
    ) {
      errors.birthday = 'Enter your birthday as a date, like 1998-04-23.';
    } else if (v.length > max && key !== 'default_pincode') {
      errors[key] = 'Keep your ' + label + ' under ' + max + ' characters.';
    } else values[key] = v;
  }
  if (Object.keys(errors).length) {
    throw new HttpError(400, 'check_fields', 'Check the marked fields.', errors);
  }
  return values;
}

const show = ({ data: d }: ExeqraRecord) => ({
  user_id: String(d.firebase_uid || ''),
  firebase_uid: String(d.firebase_uid || ''),
  full_name: String(d.full_name || ''),
  display_name: String(d.display_name || ''),
  email: String(d.email || ''),
  phone: String(d.phone || ''),
  default_pincode: String(d.default_pincode || ''),
  birthday: d.birthday ? String(d.birthday).slice(0, 10) : '',
  referral_code: String(d.referral_code || ''),
  referred_by_uid: String(d.referred_by_uid || ''),
  has_referrer: Boolean(d.referred_by_uid),
  role: String(d.role || '').trim().toLowerCase() === 'admin' ? ('admin' as const) : ('user' as const),
});

async function own(db: ExeqraDb, uid: string): Promise<ExeqraRecord | undefined> {
  const found = await db.list('users', { firebase_uid: uid });
  if (!found) throw new HttpError(503, 'not_open', 'Accounts aren’t open yet.');
  return found[0];
}

const turns = new Map<string, Promise<unknown>>();
function inTurn<T>(uid: string, work: () => Promise<T>) {
  const mine = (turns.get(uid) || Promise.resolve()).catch(() => {}).then(work);
  turns.set(uid, mine);
  return mine.finally(() => {
    if (turns.get(uid) === mine) turns.delete(uid);
  });
}
const filled = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v)) as Record<string, unknown>;
const stamp = () => new Date().toISOString();

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const suffix = (n: number) =>
  [...crypto.getRandomValues(new Uint8Array(n))]
    .map((b) => CODE_LETTERS[b % CODE_LETTERS.length])
    .join('');
export function makeReferralCode(name: string | undefined, extra = 0) {
  const stem = String(name || '')
    .normalize('NFKD')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase()
    .slice(0, 5);
  const base = stem.length >= 2 ? stem : 'RELIC';
  return (base + suffix(Math.max(3, 6 - base.length) + extra)).slice(0, 10);
}
const codeOf = (v: unknown) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');
const blank = (v: unknown) => !String(v ?? '').trim();

async function freeReferralCode(db: ExeqraDb, name: string | undefined) {
  for (let i = 0; i < 6; i++) {
    const code = makeReferralCode(name, Math.min(i, 2));
    const taken = await db.list('users', { referral_code: code }, { ignoreCase: true });
    if (!taken?.length) return code;
  }
  return null;
}

function referredByCode(body: Record<string, unknown>) {
  const code = typeof body?.referred_by_code === 'string' ? codeOf(body.referred_by_code) : '';
  return /^[A-Z0-9][A-Z0-9_-]{1,23}$/.test(code) ? code : '';
}

export const ensureUser = (db: ExeqraDb, auth: AuthUser, details: Record<string, string> = {}) =>
  inTurn(auth.uid, async () => {
    const first = filled({
      full_name: details.full_name || tidy(auth.name || '').slice(0, 100),
      phone: details.phone || (auth.phone_number && cleanPhone(auth.phone_number)) || '',
      default_pincode: details.default_pincode,
      birthday: details.birthday,
    }) as Record<string, string>;
    const record = await own(db, auth.uid);
    if (!record) {
      const now = stamp();
      const referral_code = await freeReferralCode(db, first.full_name || auth.name);
      await db.upsertUser({
        firebase_uid: auth.uid,
        ...first,
        ...filled({
          email: auth.email,
          display_name: tidy(auth.name || '').slice(0, 100),
        }),
        ...(referral_code && { referral_code }),
        created_at: now,
        updated_at: now,
      });
    } else {
      const changes = Object.fromEntries(
        Object.entries(first).filter(([k]) => !record.data[k]),
      ) as Record<string, unknown>;
      if (auth.email && auth.email !== record.data.email) changes.email = auth.email;
      if (blank(record.data.referral_code)) {
        const code = await freeReferralCode(
          db,
          String(record.data.full_name || first.full_name || auth.name),
        );
        if (code) changes.referral_code = code;
      }
      if (!Object.keys(changes).length) return record;
      await db.upsertUser({ firebase_uid: auth.uid, ...changes, updated_at: stamp() });
    }
    return (
      (await own(db, auth.uid)) ||
      record ||
      ({ id: '', data: { firebase_uid: auth.uid, ...first } } as ExeqraRecord)
    );
  });

const amount = (v: unknown) =>
  v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? 0 : Number(v);
const round = (n: number) => Math.round(n * 100) / 100;

export function walletOf(entries: (ExeqraRecord | { data?: Record<string, unknown> })[] | null | undefined, now = Date.now()) {
  const rows = (entries || []).map((e) => ('data' in e && e.data ? e.data : (e as Record<string, unknown>)));
  const expired = (e: Record<string, unknown>) => e.expires_at && Date.parse(String(e.expires_at)) <= now;
  const status = (e: Record<string, unknown>) => String(e.status || '').trim().toUpperCase();
  const balanceInr = rows
    .filter((e) => status(e) === 'ACTIVE' && !expired(e))
    .reduce((sum, e) => sum + amount(e.amount_inr), 0);
  const pendingInr = rows
    .filter((e) => status(e) === 'PENDING')
    .reduce((sum, e) => sum + amount(e.amount_inr), 0);
  const shown = rows
    .map((e) => ({
      entry_id: String(e.entry_id || ''),
      amount_inr: amount(e.amount_inr),
      entry_type: String(e.entry_type || ''),
      status: status(e) === 'ACTIVE' && expired(e) ? 'EXPIRED' : status(e),
      description: String(e.description || ''),
      expires_at: String(e.expires_at || ''),
      created_at: String(e.created_at || ''),
    }))
    .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));
  return { balanceInr: round(balanceInr), pendingInr: round(pendingInr), entries: shown };
}

async function walletFor(db: ExeqraDb, uid: string) {
  const entries = await db.listLedger(uid);
  return entries ? walletOf(entries) : undefined;
}
const withWallet = async (db: ExeqraDb, uid: string, profile: ReturnType<typeof show>) => {
  const wallet = await walletFor(db, uid);
  return { profile, ...(wallet && { wallet }) };
};

async function attribute(db: ExeqraDb, auth: AuthUser, record: ExeqraRecord, code: string) {
  if (!record || !blank(record.data.referred_by_uid)) return record;
  return inTurn(auth.uid, async () => {
    const current = (await own(db, auth.uid)) || record;
    if (!blank(current.data.referred_by_uid)) return current;
    const found = await db.list('users', { referral_code: code }, { ignoreCase: true });
    const referrer = (found || []).find(
      (r) =>
        codeOf(r.data.referral_code) === code &&
        typeof r.data.firebase_uid === 'string' &&
        r.data.firebase_uid.trim(),
    );
    if (!referrer || referrer.data.firebase_uid === auth.uid) return current;
    await db.upsertUser({
      firebase_uid: auth.uid,
      referred_by_uid: referrer.data.firebase_uid,
      updated_at: stamp(),
    });
    return (
      (await own(db, auth.uid)) ||
      ({
        ...current,
        data: { ...current.data, referred_by_uid: referrer.data.firebase_uid },
      } as ExeqraRecord)
    );
  });
}

export async function sync({
  db,
  auth,
  request,
}: {
  db: ExeqraDb;
  auth: AuthUser;
  request: Request;
}) {
  const body = await readJSON(request);
  let record = await ensureUser(db, auth, readDetails(body));
  const code = referredByCode(body);
  if (code) record = await attribute(db, auth, record, code);
  return { status: 200, body: await withWallet(db, auth.uid, show(record)) };
}

export async function read({ db, auth }: { db: ExeqraDb; auth: AuthUser }) {
  const record = await own(db, auth.uid);
  if (!record) throw new HttpError(404, 'no_profile', 'You don’t have a profile yet.');
  return { status: 200, body: await withWallet(db, auth.uid, show(record)) };
}

export async function edit({
  db,
  auth,
  request,
}: {
  db: ExeqraDb;
  auth: AuthUser;
  request: Request;
}) {
  const changes = readDetails(await readJSON(request));
  if (!Object.keys(changes).length) throw new HttpError(400, 'nothing', 'There’s nothing to save.');
  await ensureUser(db, auth);
  const record = await inTurn(auth.uid, async () => {
    await db.upsertUser({ firebase_uid: auth.uid, ...changes, updated_at: stamp() });
    return own(db, auth.uid);
  });
  return {
    status: 200,
    body: await withWallet(
      db,
      auth.uid,
      show(record || { id: '', data: { firebase_uid: auth.uid, ...changes } }),
    ),
  };
}