import { assertWriteConfigured, fail, json, refField, requireAdmin, text } from '@/lib/admin-common';
import { normaliseCode } from '@/lib/coupons';
import { HttpError, readJSON } from '@/lib/http';
import type { ExeqraDb } from '@/lib/exeqra-records';
import type { AuthUser } from '@/lib/auth';

const CODE = /^[A-Z0-9][A-Z0-9_-]{1,23}$/;
const COUPON_TYPES = ['GENERAL', 'CREATOR', 'MATCHDAY'] as const;
const DISCOUNT_TYPES = ['PERCENTAGE', 'FIXED'] as const;

function normaliseCouponRow(d: Record<string, unknown>) {
  return {
    coupon_id: text(d.coupon_id),
    code: normaliseCode(d.code),
    coupon_type: text(d.coupon_type),
    creator_id: refField(d.creator_id, 'creator_id'),
    discount_type: text(d.discount_type),
    discount_value: Number(d.discount_value) || 0,
    min_order_amount: Number(d.min_order_amount) || 0,
    max_discount_amount: Number(d.max_discount_amount) || 0,
    commission_type_override: text(d.commission_type_override),
    commission_value_override: Number(d.commission_value_override) || 0,
    starts_at: text(d.starts_at),
    ends_at: text(d.ends_at),
    usage_limit: Number(d.usage_limit) || 0,
    used_count: Number(d.used_count) || 0,
    is_active: d.is_active !== false,
    description: text(d.description),
    campaign_id: refField(d.campaign_id, 'campaign_id'),
    eligible_product_ids: text(d.eligible_product_ids),
  };
}

export function parseCouponsPath(pathname: string) {
  const base = '/api/admin/coupons';
  const rest = pathname.replace(/\/+$/, '').slice(base.length);
  if (!rest || rest === '/') return { action: 'list' as const };
  const id = decodeURIComponent(rest.split('/').filter(Boolean)[0] || '');
  return id ? { action: 'detail' as const, couponId: id } : { action: 'list' as const };
}

function readCouponInput(body: Record<string, unknown>, editing: boolean, existing?: Record<string, unknown>) {
  const errors: Record<string, string> = {};
  const code = normaliseCode(body.code ?? existing?.code);
  if (!CODE.test(code)) errors.code = 'Enter a coupon code of 2 to 24 letters, digits, - or _.';
  let coupon_id = text(body.coupon_id) || text(existing?.coupon_id);
  if (!coupon_id) coupon_id = 'cpn_' + code.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const coupon_type = text(body.coupon_type ?? existing?.coupon_type).toUpperCase();
  if (!COUPON_TYPES.includes(coupon_type as (typeof COUPON_TYPES)[number])) {
    errors.coupon_type = 'Pick general, creator, or matchday.';
  }
  const discount_type = text(body.discount_type ?? existing?.discount_type).toUpperCase();
  if (!DISCOUNT_TYPES.includes(discount_type as (typeof DISCOUNT_TYPES)[number])) {
    errors.discount_type = 'Pick percentage or fixed.';
  }
  const discount_value = Number(body.discount_value ?? existing?.discount_value);
  if (!(discount_value > 0)) errors.discount_value = 'Discount must be greater than zero.';
  if (/PERCENT/i.test(discount_type) && discount_value > 100) {
    errors.discount_value = 'Percentage cannot exceed 100.';
  }
  const creator_id = text(body.creator_id ?? existing?.creator_id);
  const commission_override = text(body.commission_type_override ?? existing?.commission_type_override);
  if (commission_override && !DISCOUNT_TYPES.includes(commission_override.toUpperCase() as (typeof DISCOUNT_TYPES)[number])) {
    errors.commission_type_override = 'Invalid commission override type.';
  }
  if (Object.keys(errors).length) throw new HttpError(400, 'check_fields', 'Check the marked fields.', errors);
  return {
    coupon_id,
    code,
    coupon_type,
    creator_id,
    discount_type,
    discount_value,
    min_order_amount: Number(body.min_order_amount ?? existing?.min_order_amount) || 0,
    max_discount_amount: Number(body.max_discount_amount ?? existing?.max_discount_amount) || 0,
    commission_type_override: commission_override,
    commission_value_override: Number(body.commission_value_override ?? existing?.commission_value_override) || 0,
    starts_at: text(body.starts_at ?? existing?.starts_at),
    ends_at: text(body.ends_at ?? existing?.ends_at),
    usage_limit: Number(body.usage_limit ?? existing?.usage_limit) || 0,
    used_count: Number(body.used_count ?? existing?.used_count) || 0,
    is_active: body.is_active !== undefined ? body.is_active !== false : existing?.is_active !== false,
    description: text(body.description ?? existing?.description),
    campaign_id: text(body.campaign_id ?? existing?.campaign_id),
    eligible_product_ids: text(body.eligible_product_ids ?? existing?.eligible_product_ids),
  };
}

export async function adminCouponsResponse(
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
    const parsed = parseCouponsPath(pathname);
    const { user } = await requireAdmin(request, { db, verify });
    const missing = !text(env?.EXEQRA_INGEST_TOKEN) ? ['EXEQRA_INGEST_TOKEN'] : [];

    if (parsed.action === 'list' && request.method === 'GET') {
      const q = text(new URL(request.url).searchParams.get('q')).toUpperCase();
      const type = text(new URL(request.url).searchParams.get('type')).toUpperCase();
      const active = new URL(request.url).searchParams.get('active');
      let coupons = ((await db.listAll('coupons')) || []).map((r) => ({
        record_id: r.id,
        ...normaliseCouponRow(r.data),
      }));
      if (type) coupons = coupons.filter((c) => c.coupon_type === type);
      if (active === '1') coupons = coupons.filter((c) => c.is_active);
      if (active === '0') coupons = coupons.filter((c) => !c.is_active);
      if (q) coupons = coupons.filter((c) => c.code.includes(q) || c.coupon_id.toUpperCase().includes(q));
      return json({ user, coupons, write_configured: missing.length === 0, missing_write_env: missing });
    }

    if (parsed.action === 'detail' && request.method === 'GET' && parsed.couponId) {
      const rows =
        (await db.list('coupons', { coupon_id: parsed.couponId })) ||
        (await db.list('coupons', { code: parsed.couponId })) ||
        [];
      if (!rows[0]) throw new HttpError(404, 'not_found', 'Coupon not found.');
      return json({ coupon: { record_id: rows[0].id, ...normaliseCouponRow(rows[0].data) } });
    }

    if (request.method === 'POST' && parsed.action === 'list') {
      assertWriteConfigured(env);
      const body = await readJSON(request);
      const data = readCouponInput(body, false);
      if (data.creator_id) {
        const cr = (await db.list('creators', { creator_id: data.creator_id })) || [];
        if (!cr.length) throw new HttpError(400, 'invalid', 'Unknown creator.', { creator_id: 'Not found.' });
      }
      const byCode = (await db.list('coupons', { code: data.code })) || [];
      if (byCode.length) throw new HttpError(409, 'exists', 'Coupon code already exists.');
      const byId = (await db.list('coupons', { coupon_id: data.coupon_id })) || [];
      if (byId.length) throw new HttpError(409, 'exists', 'Coupon id already exists.');
      const created = await db.create('coupons', data);
      return json({ ok: true, coupon: { record_id: created.id, ...normaliseCouponRow(created.data) } });
    }

    if (parsed.action === 'detail' && ['PATCH', 'PUT'].includes(request.method) && parsed.couponId) {
      assertWriteConfigured(env);
      let rows = (await db.list('coupons', { coupon_id: parsed.couponId })) || [];
      if (!rows[0]) rows = (await db.list('coupons', { code: parsed.couponId })) || [];
      if (!rows[0]) throw new HttpError(404, 'not_found', 'Coupon not found.');
      const existing = rows[0].data;
      const body = await readJSON(request);
      const data = readCouponInput(body, true, existing);
      if (data.creator_id) {
        const cr = (await db.list('creators', { creator_id: data.creator_id })) || [];
        if (!cr.length) throw new HttpError(400, 'invalid', 'Unknown creator.', { creator_id: 'Not found.' });
      }
      const codeClash =
        normaliseCode(existing.code) !== data.code
          ? (await db.list('coupons', { code: data.code })) || []
          : [];
      if (codeClash.some((r) => r.id !== rows[0].id)) {
        throw new HttpError(409, 'exists', 'Coupon code already exists.');
      }
      await db.merge('coupons', rows[0].id, data);
      const updated = (await db.list('coupons', { coupon_id: data.coupon_id }))?.[0] || rows[0];
      return json({ ok: true, coupon: { record_id: updated.id, ...normaliseCouponRow(updated.data) } });
    }

    return json({ error: { code: 'method', message: 'Not allowed.' } }, 405);
  } catch (e) {
    if (e instanceof HttpError) return fail(e);
    log('Admin coupons failed: ' + ((e as Error)?.name || 'error'));
    return json({ error: { code: 'unavailable', message: 'EXEQRA didn’t answer. Try again in a minute.' } }, 502);
  }
}