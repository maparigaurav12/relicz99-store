// /admin Matchday Campaigns API: list, create and edit Matchday campaigns, their coupon and their Home/Away jersey links.
// Only a signed-in shopper whose EXEQRA Users record has role "admin" may use it.
// Writes go through EXEQRA Collection Ingest, in reference order: Coupons, then Matchday Campaigns, then Matchday Campaign Products.
// The three ingest tokens are read only from the environment and never sent to the browser or written to logs.
import { authenticate } from '../auth.mjs';
import { HttpError, readJSON } from '../http.mjs';
import { moment, slugify, statusAt, normaliseCampaign } from '../matchday.mjs';
import { fetchView, campaignsView, productsLinkView, couponsView, resolveCampaigns, linksByCampaign, refValue, idList } from '../matchdayRefs.mjs';

export const INGEST = {
  coupons: { env: 'EXEQRA_COUPONS_INGEST_TOKEN', path: 'ck_e5b2dd3ba98900ec' },
  campaigns: { env: 'EXEQRA_MATCHDAY_CAMPAIGNS_INGEST_TOKEN', path: 'ck_04ef4b648a964e89' },
  products: { env: 'EXEQRA_MATCHDAY_PRODUCTS_INGEST_TOKEN', path: 'ck_a5a21848510100b5' }
};
const PRODUCTS_VIEW = 'vw_94af1a337383c8e5';
const VARIANTS_VIEW = 'vw_c8c1f06ab453923b';

const text = v => typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const dataOf = r => r?.data && typeof r.data === 'object' ? r.data : r;
const isAdminRole = v => text(v).toLowerCase() === 'admin';
export const roleOf = d => isAdminRole(d?.role) ? 'admin' : 'user';

// Signed in (401 otherwise) and Users.role === 'admin' (403 otherwise). Looked up by firebase_uid, then by the verified email.
export async function requireAdmin(request, { db, verify }) {
  const auth = await authenticate(request, verify);
  let record = (await db.list('users', { firebase_uid: auth.uid }))?.[0] || null;
  if (!record && auth.email) {
    const byEmail = (await db.list('users', { email: auth.email }, { ignoreCase: true })) || [];
    // An email match only counts when that record isn't tied to a different Firebase account.
    record = byEmail.find(r => !text(r.data?.firebase_uid) || r.data.firebase_uid === auth.uid) || null;
  }
  if (!record || !isAdminRole(record.data?.role)) throw new HttpError(403, 'admin_required', 'Admin access required.');
  return { auth, user: { email: text(record.data?.email) || auth.email || '', role: 'admin' } };
}

const missingTokens = env => Object.values(INGEST).filter(i => !text(env?.[i.env])).map(i => i.env);

async function ingest(kind, records, env, fetchImpl) {
  if (!records.length) return;
  const { path, env: name } = INGEST[kind];
  const base = (env.EXEQRA_BASE_URL?.trim() || 'https://api.exeqra.com').replace(/\/+$/, '').replace(/\/api$/i, '');
  const url = env[name + '_URL']?.trim() || base + '/api/ingest/collections/' + path;
  let res;
  try {
    res = await fetchImpl(url, { method: 'POST', headers: { authorization: 'Bearer ' + text(env[name]), 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ records }), redirect: 'error', signal: AbortSignal.timeout(10000) });
  } catch (e) { throw new HttpError(502, 'write_failed', 'EXEQRA didn’t answer while saving ' + kind + '. Try again.'); }
  if (!res.ok) throw new HttpError(502, 'write_failed', 'EXEQRA refused to save ' + kind + ' (' + res.status + ').' + (kind !== 'coupons' ? ' Earlier steps may already be saved.' : ''));
}

async function loadAll(env, fetchImpl) {
  const soft = p => p.catch(() => null);
  const [campaigns, mappings, coupons, products, variants] = await Promise.all([
    fetchView(env, campaignsView(env), fetchImpl),
    fetchView(env, productsLinkView(env), fetchImpl),
    fetchView(env, couponsView(env), fetchImpl, { limit: 50 }),
    fetchView(env, env.EXEQRA_PRODUCTS_VIEW?.trim() || PRODUCTS_VIEW, fetchImpl),
    soft(fetchView(env, env.EXEQRA_VARIANTS_VIEW?.trim() || VARIANTS_VIEW, fetchImpl))
  ]);
  return { campaigns, mappings, coupons, products, variants };
}

function stockByProduct(variants) {
  const out = new Map();
  for (const v of variants || []) {
    if (v.is_active === false) continue;
    const id = refValue(v.product_id, 'product_id');
    if (!id) continue;
    const n = Number(v.available_quantity);
    const qty = Number.isFinite(n) ? Math.max(0, n) : /OUT/i.test(text(v.stock_status)) ? 0 : 0;
    const cur = out.get(id) || { available: 0, sizes: {} };
    cur.available += qty;
    if (text(v.size)) cur.sizes[text(v.size)] = qty;
    out.set(id, cur);
  }
  return out;
}

function productList(products, variants) {
  const stock = variants ? stockByProduct(variants) : null;
  return products.map(p => {
    const id = refValue(p.product_id, 'product_id');
    const s = stock?.get(id);
    const available = s ? s.available : Number(p.available_stock ?? p.total_stock) || 0;
    const image = p.primary_image_url && typeof p.primary_image_url === 'object' ? text(p.primary_image_url.url) : text(p.primary_image_url);
    return {
      product_id: id, name: text(p.product_name) || text(p.name), slug: text(p.slug), team: text(p.team_name), sport: text(p.sport), kit: text(p.kit),
      price: Number(p.selling_price) || 0, image, available_stock: available, sizes: s ? s.sizes : undefined,
      in_stock: available > 0 && p.is_active !== false && !/OUT/i.test(text(p.stock_status)), is_active: p.is_active !== false
    };
  }).filter(p => p.product_id).sort((a, b) => a.team.localeCompare(b.team) || a.name.localeCompare(b.name));
}

function couponList(coupons) {
  return coupons.map(c => ({
    coupon_id: refValue(c.coupon_id, 'coupon_id'), code: text(c.code).toUpperCase(), coupon_type: text(c.coupon_type),
    discount_type: text(c.discount_type), discount_value: Number(c.discount_value) || 0, starts_at: text(c.starts_at), ends_at: text(c.ends_at),
    is_active: c.is_active !== false, description: text(c.description), campaign_id: refValue(c.campaign_id, 'campaign_id'), eligible_product_ids: idList(c.eligible_product_ids)
  })).filter(c => c.coupon_id || c.code);
}

// Every campaign, cancelled ones included, with status from the server clock and references resolved.
export function adminCampaigns(campaigns, mappings, coupons, now = Date.now()) {
  const resolved = resolveCampaigns(campaigns, mappings, coupons);
  const seen = new Set(), out = [];
  for (const r of resolved) {
    const raw = dataOf(r);
    const c = normaliseCampaign(r);
    if (!c) continue;
    const key = c.campaign_id || c.slug;
    if (seen.has(key)) continue;
    seen.add(key);
    const { _opens, _closes, _kickoff, is_active, ...rest } = c;
    out.push({
      ...rest, status: statusAt(c, now), is_active,
      coupon_id: text(raw.coupon_id), coupon: raw.coupon || null,
      products_source: raw.products_source, coupon_source: raw.coupon_source,
      legacy: { home_product_ids: idList(dataOf(campaigns.find(x => refValue(dataOf(x).campaign_id, 'campaign_id') === c.campaign_id))?.home_product_ids), coupon_code: text(dataOf(campaigns.find(x => refValue(dataOf(x).campaign_id, 'campaign_id') === c.campaign_id))?.coupon_code) }
    });
  }
  return out.sort((a, b) => Date.parse(b.kickoff_at || 0) - Date.parse(a.kickoff_at || 0));
}

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const fail = e => { if (e instanceof HttpError) return json({ error: { code: e.code, message: e.message, ...(e.fields && { fields: e.fields }) } }, e.status); throw e; };

// Dates from the form: an ISO string with a zone, or a datetime-local value, which is read as India time.
function adminMoment(v) {
  const s = text(v);
  if (!s) return NaN;
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(s)) return Date.parse(s + '+05:30');
  return moment(s);
}
const iso = t => new Date(t).toISOString();
const CODE = /^[A-Z0-9][A-Z0-9_-]{1,23}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{1,79}$/;

function readCampaignInput(body, { editing, all }) {
  const errors = {};
  const need = (k, label, max = 120) => { const v = text(body[k]); if (!v) errors[k] = 'Enter the ' + label + '.'; else if (v.length > max) errors[k] = 'Keep the ' + label + ' under ' + max + ' characters.'; return v; };
  const match_title = need('match_title', 'match title');
  const home_team = need('home_team', 'home team', 80), away_team = need('away_team', 'away team', 80);
  const competition = text(body.competition).slice(0, 80);
  let slug = slugify(body.slug) || (editing ? '' : slugify(match_title));
  if (!slug && !editing) errors.slug = 'Enter a slug.';
  const kickoff = adminMoment(body.kickoff_at), opens = adminMoment(body.opens_at), closes = adminMoment(body.closes_at);
  if (!Number.isFinite(kickoff)) errors.kickoff_at = 'Enter the kickoff date and time.';
  if (!Number.isFinite(opens)) errors.opens_at = 'Enter when the offer opens.';
  if (!Number.isFinite(closes)) errors.closes_at = 'Enter when the offer closes.';
  if (Number.isFinite(opens) && Number.isFinite(closes) && closes <= opens) errors.closes_at = 'The offer must close after it opens.';
  const ids = v => [...new Set((Array.isArray(v) ? v : idList(v)).map(x => text(x)).filter(Boolean))];
  const home = ids(body.home_product_ids), away = ids(body.away_product_ids).filter(id => !home.includes(id));
  if (!home.length && !away.length) errors.products = 'Choose at least one jersey for the home or away side.';
  const known = new Set(all.products.map(p => refValue(p.product_id, 'product_id')));
  const unknown = [...home, ...away].filter(id => !known.has(id));
  if (unknown.length) errors.products = 'Unknown jersey: ' + unknown.join(', ') + '.';

  const existing = all.campaigns.map(dataOf);
  let campaign_id = text(body.campaign_id);
  if (editing) {
    if (!campaign_id || !existing.some(c => refValue(c.campaign_id, 'campaign_id') === campaign_id)) throw new HttpError(404, 'not_found', 'That campaign doesn’t exist.');
    const current = existing.find(c => refValue(c.campaign_id, 'campaign_id') === campaign_id);
    slug = slugify(current.slug) || slug; // the slug stays as it was on edit
  } else {
    if (!campaign_id) {
      const day = Number.isFinite(kickoff) ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(kickoff)).replace(/-/g, '') : '';
      const tag = t => slugify(t).split('-').filter(w => !/^(fc|cf|afc|rcd)$/.test(w)).join('').slice(0, 3).toUpperCase() || 'TBD';
      campaign_id = 'MC-' + tag(home_team) + '-' + tag(away_team) + '-' + day;
    }
    if (!ID.test(campaign_id)) errors.campaign_id = 'Use letters, digits, - or _ for the campaign id.';
    if (existing.some(c => refValue(c.campaign_id, 'campaign_id') === campaign_id)) errors.campaign_id = 'A campaign with id ' + campaign_id + ' already exists.';
    if (existing.some(c => slugify(c.slug) === slug)) errors.slug = 'A campaign with the slug ' + slug + ' already exists.';
  }

  // Coupon: create/update a Matchday coupon, or link an existing one.
  const input = body.coupon && typeof body.coupon === 'object' ? body.coupon : {};
  const mode = text(input.mode).toLowerCase() === 'existing' ? 'existing' : 'new';
  const coupons = all.coupons.map(dataOf);
  let coupon = null;
  if (mode === 'existing') {
    const ref = text(input.coupon_id) || text(input.code).toUpperCase();
    coupon = coupons.find(c => ref && (refValue(c.coupon_id, 'coupon_id') === ref || text(c.code).toUpperCase() === ref.toUpperCase())) || null;
    if (!coupon) errors.coupon = 'Choose an existing coupon to link.';
  } else {
    const code = text(input.code).toUpperCase().replace(/\s+/g, '');
    if (!CODE.test(code)) errors.coupon_code = 'Enter a coupon code of 2 to 24 letters, digits, - or _.';
    const pct = input.discount_value === undefined || input.discount_value === '' ? 15 : Number(input.discount_value);
    if (!(pct > 0 && pct <= 100)) errors.discount_value = 'Enter a discount between 1 and 100%.';
    const clash = coupons.find(c => text(c.code).toUpperCase() === code);
    const own = editing ? refValue(existing.find(c => refValue(c.campaign_id, 'campaign_id') === campaign_id)?.coupon_id, 'coupon_id') : '';
    if (clash && !(editing && (refValue(clash.coupon_id, 'coupon_id') === own || refValue(clash.campaign_id, 'campaign_id') === campaign_id))) errors.coupon_code = 'The coupon code ' + code + ' already exists. Link it as an existing coupon instead.';
    coupon = { code, discount_value: pct, description: text(input.description).slice(0, 240) || pct + '% off eligible Matchday jerseys — ' + match_title, coupon_id: clash ? refValue(clash.coupon_id, 'coupon_id') : 'cpn_' + code.toLowerCase().replace(/[^a-z0-9]+/g, '_'), existing: clash || null };
  }
  if (Object.keys(errors).length) throw new HttpError(400, 'check_fields', 'Check the marked fields.', errors);
  return { campaign_id, slug, match_title, home_team, away_team, competition, kickoff, opens, closes, home, away, is_cancelled: body.is_cancelled === true || /^(true|1|yes)$/i.test(text(body.is_cancelled)), mode, coupon };
}

async function save(body, { editing, env, fetchImpl, now }) {
  const missing = missingTokens(env);
  if (missing.length) throw new HttpError(503, 'write_not_configured', 'Admin writes aren’t configured yet. Add ' + missing.join(', ') + ' to the server environment (Vercel project settings).');
  const all = await loadAll(env, fetchImpl);
  const v = readCampaignInput(body, { editing, all });
  const eligible = [...v.home, ...v.away];
  const coupon_id = v.mode === 'existing' ? refValue(v.coupon.coupon_id, 'coupon_id') : v.coupon.coupon_id;
  const code = text(v.coupon.code).toUpperCase();
  const pct = v.mode === 'existing' ? Number(v.coupon.discount_value) || 15 : v.coupon.discount_value;

  // 1. Coupons
  if (v.mode === 'new') {
    await ingest('coupons', [{
      coupon_id, code, coupon_type: 'MATCHDAY', discount_type: 'PERCENTAGE', discount_value: pct,
      starts_at: iso(v.opens), ends_at: iso(v.closes), is_active: true, campaign_id: v.campaign_id,
      eligible_product_ids: eligible.join(','), description: v.coupon.description
    }], env, fetchImpl);
  }
  // 2. Matchday Campaigns, with the coupon_id reference (legacy text fields kept in step for older readers).
  await ingest('campaigns', [{
    campaign_id: v.campaign_id, slug: v.slug, match_title: v.match_title, home_team: v.home_team, away_team: v.away_team, competition: v.competition,
    kickoff_at: iso(v.kickoff), opens_at: iso(v.opens), closes_at: iso(v.closes), is_cancelled: editing ? v.is_cancelled : false,
    coupon_id, coupon_code: code, discount_percentage: pct,
    home_product_ids: v.home.join(','), away_product_ids: v.away.join(','), eligible_product_ids: eligible.join(',')
  }], env, fetchImpl);
  // 3. Matchday Campaign Products: current selections active, removed links switched off.
  const rows = [
    ...v.home.map(p => ({ mapping_id: v.campaign_id + '__' + p, campaign_id: v.campaign_id, product_id: p, side: 'HOME', is_active: true })),
    ...v.away.map(p => ({ mapping_id: v.campaign_id + '__' + p, campaign_id: v.campaign_id, product_id: p, side: 'AWAY', is_active: true }))
  ];
  if (editing) {
    for (const m of all.mappings.map(dataOf)) {
      if (refValue(m.campaign_id, 'campaign_id') !== v.campaign_id) continue;
      const p = refValue(m.product_id, 'product_id');
      if (!p || eligible.includes(p)) continue;
      if (m.is_active === false) continue;
      rows.push({ mapping_id: text(m.mapping_id) || v.campaign_id + '__' + p, campaign_id: v.campaign_id, product_id: p, side: text(m.side).toUpperCase() === 'AWAY' ? 'AWAY' : 'HOME', is_active: false });
    }
  }
  await ingest('products', rows, env, fetchImpl);

  const after = await loadAll(env, fetchImpl).catch(() => null);
  const list = after ? adminCampaigns(after.campaigns, after.mappings, after.coupons, now()) : [];
  return { ok: true, campaign_id: v.campaign_id, campaign: list.find(c => c.campaign_id === v.campaign_id) || null, campaigns: list };
}

export async function adminMatchdayResponse(request, { db, verify, env = process.env, fetch = globalThis.fetch, now = Date.now, log = console.error } = {}) {
  try {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
    if (!['GET', 'POST', 'PUT', 'PATCH'].includes(request.method)) return json({ error: { code: 'method', message: 'Not allowed.' } }, 405);
    const { user } = await requireAdmin(request, { db, verify });
    if (request.method === 'GET') {
      const all = await loadAll(env, fetch);
      const missing = missingTokens(env);
      return json({
        user, server_now: new Date(now()).toISOString(),
        campaigns: adminCampaigns(all.campaigns, all.mappings, all.coupons, now()),
        products: productList(all.products, all.variants),
        coupons: couponList(all.coupons),
        write_configured: missing.length === 0, missing_write_env: missing
      });
    }
    const body = await readJSON(request);
    const result = await save(body, { editing: request.method !== 'POST', env, fetchImpl: fetch, now });
    return json(result, 200);
  } catch (e) {
    if (e instanceof HttpError) return fail(e);
    log('Admin matchday request failed: ' + (e?.name || 'error'));
    return json({ error: { code: 'unavailable', message: 'EXEQRA didn’t answer. Try again in a minute.' } }, 502);
  }
}
