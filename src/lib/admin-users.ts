import {
  assertWriteConfigured,
  fail,
  json,
  refField,
  requireAdmin,
  round,
  text,
} from '@/lib/admin-common';
import { HttpError, readJSON } from '@/lib/http';
import { makeReferralCode } from '@/lib/profile';
import type { ExeqraDb } from '@/lib/exeqra-records';
import type { AuthUser } from '@/lib/auth';

const CREATOR_TYPES = ['INFLUENCER', 'AMBASSADOR', 'PARTNER'] as const;
const DISCOUNT_TYPES = ['PERCENTAGE', 'FIXED'] as const;
const USER_ROLES = ['user', 'admin'] as const;

function normaliseUser(
  d: Record<string, unknown>,
  extras: {
    order_count?: number;
    store_credit?: number;
    creator?: Record<string, unknown> | null;
    is_creator?: boolean;
  } = {},
) {
  return {
    firebase_uid: text(d.firebase_uid),
    email: text(d.email),
    phone: text(d.phone),
    display_name: text(d.display_name),
    full_name: text(d.full_name),
    default_pincode: text(d.default_pincode),
    birthday: text(d.birthday),
    referral_code: text(d.referral_code),
    referred_by_uid: text(d.referred_by_uid),
    role: text(d.role) === 'admin' ? 'admin' : 'user',
    created_at: text(d.created_at),
    updated_at: text(d.updated_at),
    ...extras,
  };
}

function normaliseCreator(d: Record<string, unknown>) {
  return {
    creator_id: text(d.creator_id),
    creator_name: text(d.creator_name),
    creator_type: text(d.creator_type),
    handle: text(d.handle),
    email: text(d.email),
    phone: text(d.phone),
    default_discount_type: text(d.default_discount_type),
    default_discount_value: Number(d.default_discount_value) || 0,
    commission_type: text(d.commission_type),
    commission_value: Number(d.commission_value) || 0,
    payout_upi: text(d.payout_upi),
    payout_bank_details: text(d.payout_bank_details),
    auth_uid: text(d.auth_uid),
    is_active: d.is_active !== false,
    notes: text(d.notes),
  };
}

async function storeCredit(db: ExeqraDb, uid: string) {
  const rows = (await db.listLedger(uid)) || [];
  return round(
    rows
      .filter((r) => text(r.data.status).toUpperCase() === 'ACTIVE')
      .reduce((s, r) => s + (Number(r.data.amount_inr) || 0), 0),
  );
}

async function orderCount(db: ExeqraDb, uid: string) {
  const byUid = (await db.list('orders', { firebase_uid: uid })) || [];
  const byUser = (await db.list('orders', { user_id: uid })) || [];
  const ids = new Set([...byUid, ...byUser].map((r) => text(r.data.order_id)));
  return ids.size;
}

export function parseUsersPath(pathname: string) {
  const base = '/api/admin/users';
  const rest = pathname.replace(/\/+$/, '').slice(base.length);
  if (!rest || rest === '/') return { action: 'list' as const };
  const uid = decodeURIComponent(rest.split('/').filter(Boolean)[0] || '');
  return uid ? { action: 'detail' as const, uid } : { action: 'list' as const };
}

export function parseCreatorsPath(pathname: string) {
  const base = '/api/admin/creators';
  const rest = pathname.replace(/\/+$/, '').slice(base.length);
  if (!rest || rest === '/') return { action: 'list' as const };
  const id = decodeURIComponent(rest.split('/').filter(Boolean)[0] || '');
  return id ? { action: 'detail' as const, creatorId: id } : { action: 'list' as const };
}

async function freeReferralCode(db: ExeqraDb, name: string | undefined) {
  for (let i = 0; i < 6; i++) {
    const code = makeReferralCode(name, Math.min(i, 2));
    const taken = await db.list('users', { referral_code: code }, { ignoreCase: true });
    if (!taken?.length) return code;
  }
  return null;
}

function readUserCreate(body: Record<string, unknown>) {
  const errors: Record<string, string> = {};
  const firebase_uid = text(body.firebase_uid, 128);
  if (!firebase_uid) errors.firebase_uid = 'Enter the Firebase uid.';
  const email = text(body.email, 200);
  const phone = text(body.phone, 32);
  const full_name = text(body.full_name, 120);
  const display_name = text(body.display_name, 120);
  if (!email && !phone && !full_name) errors.email = 'Enter an email, phone, or name.';
  const role = text(body.role).toLowerCase() || 'user';
  if (!USER_ROLES.includes(role as (typeof USER_ROLES)[number])) errors.role = 'Invalid role.';
  if (Object.keys(errors).length) throw new HttpError(400, 'check_fields', 'Check the marked fields.', errors);
  const now = new Date().toISOString();
  return {
    firebase_uid,
    email,
    phone,
    full_name,
    display_name,
    default_pincode: text(body.default_pincode, 12),
    birthday: text(body.birthday, 32),
    role,
    created_at: now,
    updated_at: now,
  };
}

function readUserPatch(body: Record<string, unknown>, selfUid: string, targetUid: string) {
  const errors: Record<string, string> = {};
  const out: Record<string, unknown> = { updated_at: new Date().toISOString() };
  const role = text(body.role).toLowerCase();
  if (role) {
    if (!USER_ROLES.includes(role as (typeof USER_ROLES)[number])) errors.role = 'Invalid role.';
    else if (targetUid === selfUid && role !== 'admin') errors.role = 'You cannot remove your own admin access.';
    else out.role = role;
  }
  for (const [k, max] of [
    ['email', 200],
    ['phone', 32],
    ['display_name', 120],
    ['full_name', 120],
    ['default_pincode', 12],
    ['birthday', 32],
  ] as const) {
    if (body[k] !== undefined) out[k] = text(body[k], max);
  }
  if (Object.keys(errors).length) throw new HttpError(400, 'check_fields', 'Check the marked fields.', errors);
  return out;
}

function readCreatorInput(body: Record<string, unknown>, editing: boolean) {
  const errors: Record<string, string> = {};
  const need = (k: string, label: string) => {
    const v = text(body[k]);
    if (!v) errors[k] = 'Enter ' + label + '.';
    return v;
  };
  let creator_id = text(body.creator_id);
  if (!editing && !creator_id) {
    const name = text(body.creator_name).toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40);
    creator_id = 'cr_' + (name || 'creator') + '_' + Date.now().toString(36).slice(-4);
  }
  if (editing && !creator_id) errors.creator_id = 'Missing creator id.';
  const creator_name = need('creator_name', 'creator name');
  const creator_type = text(body.creator_type).toUpperCase();
  if (!CREATOR_TYPES.includes(creator_type as (typeof CREATOR_TYPES)[number])) {
    errors.creator_type = 'Pick influencer, ambassador, or partner.';
  }
  const commission_type = text(body.commission_type).toUpperCase();
  if (!DISCOUNT_TYPES.includes(commission_type as (typeof DISCOUNT_TYPES)[number])) {
    errors.commission_type = 'Commission type must be percentage or fixed.';
  }
  const commission_value = Number(body.commission_value);
  if (!(commission_value >= 0)) errors.commission_value = 'Enter commission value.';
  const default_discount_type = text(body.default_discount_type).toUpperCase();
  if (default_discount_type && !DISCOUNT_TYPES.includes(default_discount_type as (typeof DISCOUNT_TYPES)[number])) {
    errors.default_discount_type = 'Invalid discount type.';
  }
  if (Object.keys(errors).length) throw new HttpError(400, 'check_fields', 'Check the marked fields.', errors);
  return {
    creator_id,
    creator_name,
    creator_type,
    handle: text(body.handle),
    email: text(body.email),
    phone: text(body.phone),
    default_discount_type: default_discount_type || '',
    default_discount_value: Number(body.default_discount_value) || 0,
    commission_type,
    commission_value,
    payout_upi: text(body.payout_upi),
    payout_bank_details: text(body.payout_bank_details),
    auth_uid: text(body.auth_uid),
    is_active: body.is_active !== false,
    notes: text(body.notes),
  };
}

export async function adminUsersResponse(
  request: Request,
  {
    db,
    verify,
    env = process.env,
    log = console.error,
  }: {
    db: ExeqraDb;
    verify: (t: string) => Promise<AuthUser>;
    env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
    log?: (msg: string) => void;
  },
) {
  try {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
    const pathname = new URL(request.url).pathname.replace(/\/+$/, '');
    const parsed = parseUsersPath(pathname);
    const { auth, user } = await requireAdmin(request, { db, verify });
    const missing = !text(env?.EXEQRA_INGEST_TOKEN) ? ['EXEQRA_INGEST_TOKEN'] : [];

    const creators = ((await db.listAll('creators')) || []).map((r) => r.data);
    const creatorUids = new Set(creators.map((c) => text(c.auth_uid)).filter(Boolean));

    if (parsed.action === 'list' && request.method === 'GET') {
      const filter = text(new URL(request.url).searchParams.get('filter')).toLowerCase();
      const q = text(new URL(request.url).searchParams.get('q')).toLowerCase();
      let users = ((await db.listAll('users')) || []).map((r) => ({
        record_id: r.id,
        ...normaliseUser(r.data, {
          is_creator: creatorUids.has(text(r.data.firebase_uid)),
        }),
      }));
      if (filter === 'admin') users = users.filter((u) => u.role === 'admin');
      else if (filter === 'creators') users = users.filter((u) => u.is_creator);
      else if (filter === 'users') users = users.filter((u) => u.role !== 'admin' && !u.is_creator);
      if (q) {
        users = users.filter((u) =>
          [u.firebase_uid, u.email, u.phone, u.full_name, u.display_name, u.referral_code]
            .join(' ')
            .toLowerCase()
            .includes(q),
        );
      }
      return json({ user, users, write_configured: missing.length === 0, missing_write_env: missing });
    }

    if (parsed.action === 'list' && request.method === 'POST') {
      assertWriteConfigured(env);
      const body = await readJSON(request);
      const data = readUserCreate(body);
      const clash = (await db.list('users', { firebase_uid: data.firebase_uid })) || [];
      if (clash.length) throw new HttpError(409, 'exists', 'A user with this Firebase uid already exists.');
      const referral_code = await freeReferralCode(db, data.full_name || data.display_name);
      const created = await db.create('users', { ...data, ...(referral_code && { referral_code }) });
      return json({ ok: true, profile: normaliseUser(created.data), record_id: created.id });
    }

    if (parsed.action === 'detail' && request.method === 'GET' && parsed.uid) {
      const rows = (await db.list('users', { firebase_uid: parsed.uid })) || [];
      if (!rows[0]) throw new HttpError(404, 'not_found', 'User not found.');
      const d = rows[0].data;
      const linked = creators.find((c) => text(c.auth_uid) === parsed.uid) || null;
      const credit = await storeCredit(db, parsed.uid);
      const orders = await orderCount(db, parsed.uid);
      return json({
        user,
        profile: normaliseUser(d, { store_credit: credit, order_count: orders, creator: linked ? normaliseCreator(linked) : null }),
        record_id: rows[0].id,
        write_configured: missing.length === 0,
        missing_write_env: missing,
      });
    }

    if (parsed.action === 'detail' && request.method === 'PATCH' && parsed.uid) {
      assertWriteConfigured(env);
      const rows = (await db.list('users', { firebase_uid: parsed.uid })) || [];
      if (!rows[0]) throw new HttpError(404, 'not_found', 'User not found.');
      const body = await readJSON(request);
      const patch = readUserPatch(body, auth.uid, parsed.uid);
      await db.merge('users', rows[0].id, patch);
      const updated = (await db.list('users', { firebase_uid: parsed.uid }))?.[0];
      return json({ ok: true, profile: normaliseUser(updated?.data || {}) });
    }

    return json({ error: { code: 'method', message: 'Not allowed.' } }, 405);
  } catch (e) {
    if (e instanceof HttpError) return fail(e);
    log('Admin users failed: ' + ((e as Error)?.name || 'error'));
    return json({ error: { code: 'unavailable', message: 'EXEQRA didn’t answer. Try again in a minute.' } }, 502);
  }
}

export async function adminCreatorsResponse(
  request: Request,
  {
    db,
    verify,
    env = process.env,
    log = console.error,
  }: {
    db: ExeqraDb;
    verify: (t: string) => Promise<AuthUser>;
    env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
    log?: (msg: string) => void;
  },
) {
  try {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
    const pathname = new URL(request.url).pathname.replace(/\/+$/, '');
    const parsed = parseCreatorsPath(pathname);
    await requireAdmin(request, { db, verify });
    const missing = !text(env?.EXEQRA_INGEST_TOKEN) ? ['EXEQRA_INGEST_TOKEN'] : [];

    if (parsed.action === 'list' && request.method === 'GET') {
      const q = text(new URL(request.url).searchParams.get('q')).toLowerCase();
      let list = ((await db.listAll('creators')) || []).map((r) => ({
        record_id: r.id,
        ...normaliseCreator(r.data),
      }));
      if (q) {
        list = list.filter((c) =>
          [c.creator_id, c.creator_name, c.handle, c.email, c.auth_uid].join(' ').toLowerCase().includes(q),
        );
      }
      return json({ creators: list, write_configured: missing.length === 0, missing_write_env: missing });
    }

    if (parsed.action === 'detail' && request.method === 'GET' && parsed.creatorId) {
      const rows = (await db.list('creators', { creator_id: parsed.creatorId })) || [];
      if (!rows[0]) throw new HttpError(404, 'not_found', 'Creator not found.');
      return json({ creator: { record_id: rows[0].id, ...normaliseCreator(rows[0].data) } });
    }

    if (request.method === 'POST' && parsed.action === 'list') {
      assertWriteConfigured(env);
      const body = await readJSON(request);
      const data = readCreatorInput(body, false);
      const clash = (await db.list('creators', { creator_id: data.creator_id })) || [];
      if (clash.length) throw new HttpError(409, 'exists', 'Creator id already exists.');
      const created = await db.create('creators', data);
      return json({ ok: true, creator: { record_id: created.id, ...normaliseCreator(created.data) } });
    }

    if (parsed.action === 'detail' && ['PATCH', 'PUT'].includes(request.method) && parsed.creatorId) {
      assertWriteConfigured(env);
      const rows = (await db.list('creators', { creator_id: parsed.creatorId })) || [];
      if (!rows[0]) throw new HttpError(404, 'not_found', 'Creator not found.');
      const body = await readJSON(request);
      const data = readCreatorInput({ ...normaliseCreator(rows[0].data), ...body, creator_id: parsed.creatorId }, true);
      await db.merge('creators', rows[0].id, data);
      const updated = (await db.list('creators', { creator_id: parsed.creatorId }))?.[0];
      return json({ ok: true, creator: { record_id: updated?.id, ...normaliseCreator(updated?.data || {}) } });
    }

    return json({ error: { code: 'method', message: 'Not allowed.' } }, 405);
  } catch (e) {
    if (e instanceof HttpError) return fail(e);
    log('Admin creators failed: ' + ((e as Error)?.name || 'error'));
    return json({ error: { code: 'unavailable', message: 'EXEQRA didn’t answer. Try again in a minute.' } }, 502);
  }
}