'use client';

import { AdminFormModal } from '@/components/admin/AdminFormSection';
import { AdminSearchMulti, AdminSearchSelect } from '@/components/admin/AdminSearchSelect';
import { AdminPageHead, AdminTableSkeleton, istLabel } from '@/components/admin/AdminShell';
import { isoToIstDatetimeLocal } from '@/lib/admin-datetime';
import { authApi, authProblem } from '@/lib/auth-client';
import { useCallback, useEffect, useMemo, useState } from 'react';

type Product = {
  product_id: string;
  name?: string;
  team?: string;
  image?: string;
  in_stock?: boolean;
  available_stock?: number;
};

type CouponOption = {
  coupon_id: string;
  code: string;
  coupon_type?: string;
  discount_value?: number;
  is_active?: boolean;
};

type Campaign = {
  campaign_id?: string;
  match_title?: string;
  home_team?: string;
  away_team?: string;
  competition?: string;
  status?: string;
  kickoff_at?: string;
  opens_at?: string;
  closes_at?: string;
  home_product_ids?: string[];
  away_product_ids?: string[];
  coupon_id?: string;
  coupon_code?: string;
  discount_percentage?: number;
  slug?: string;
  products_source?: string;
  is_cancelled?: boolean;
};

type AdminPayload = {
  user?: { email?: string; role?: string };
  campaigns?: Campaign[];
  products?: Product[];
  coupons?: CouponOption[];
  write_configured?: boolean;
  missing_write_env?: string[];
};

type CampaignForm = {
  campaign_id?: string;
  match_title: string;
  home_team: string;
  away_team: string;
  competition: string;
  kickoff_at: string;
  opens_at: string;
  closes_at: string;
  home_product_ids: string[];
  away_product_ids: string[];
  coupon_mode: 'new' | 'existing';
  coupon_code: string;
  discount_value: number;
  coupon_description: string;
  coupon_id: string;
  is_cancelled: boolean;
};

const emptyForm = (): CampaignForm => ({
  match_title: '',
  home_team: '',
  away_team: '',
  competition: '',
  kickoff_at: '',
  opens_at: '',
  closes_at: '',
  home_product_ids: [],
  away_product_ids: [],
  coupon_mode: 'new',
  coupon_code: '',
  discount_value: 15,
  coupon_description: '',
  coupon_id: '',
  is_cancelled: false,
});

function shiftIst(local: string, days: number) {
  if (!local) return '';
  const t = Date.parse(local + ':00+05:30');
  if (Number.isNaN(t)) return '';
  return isoToIstDatetimeLocal(new Date(t + days * 86400000).toISOString());
}

export function AdminConsole() {
  const [data, setData] = useState<AdminPayload | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<CampaignForm | null>(null);
  const [editing, setEditing] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const payload = (await authApi('/api/admin/matchday')) as AdminPayload;
      setData(payload);
    } catch (e) {
      setLoadError(authProblem(e as { message?: string }));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const all = data?.campaigns || [];
    const tally = (s: string) => (s === 'ALL' ? all.length : all.filter((c) => c.status === s).length);
    return {
      ALL: tally('ALL'),
      ACTIVE: tally('ACTIVE'),
      UPCOMING: tally('UPCOMING'),
      CLOSED: tally('CLOSED'),
      CANCELLED: tally('CANCELLED'),
    };
  }, [data?.campaigns]);

  const filtered = useMemo(() => {
    const all = data?.campaigns || [];
    const q = query.trim().toLowerCase();
    return all.filter(
      (c) =>
        (filter === 'ALL' || c.status === filter) &&
        (!q ||
          [c.match_title, c.home_team, c.away_team, c.competition, c.coupon_code, c.campaign_id, c.slug].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(q),
          )),
    );
  }, [data?.campaigns, filter, query]);

  const productName = (id: string) => data?.products?.find((p) => p.product_id === id)?.name || id;
  const productOptions = (data?.products || []).map((p) => ({
    value: p.product_id,
    label: p.name || p.product_id,
    hint: [p.team, p.in_stock ? (p.available_stock ?? 0) + ' in stock' : 'Out of stock'].filter(Boolean).join(' · '),
  }));

  const openNew = () => {
    setEditing(false);
    setFormError('');
    setForm(emptyForm());
  };

  const openEdit = (c: Campaign) => {
    setEditing(true);
    setFormError('');
    setForm({
      campaign_id: c.campaign_id,
      match_title: c.match_title || '',
      home_team: c.home_team || '',
      away_team: c.away_team || '',
      competition: c.competition || '',
      kickoff_at: isoToIstDatetimeLocal(c.kickoff_at),
      opens_at: isoToIstDatetimeLocal(c.opens_at),
      closes_at: isoToIstDatetimeLocal(c.closes_at),
      home_product_ids: c.home_product_ids || [],
      away_product_ids: c.away_product_ids || [],
      coupon_mode: c.coupon_id || c.coupon_code ? 'existing' : 'new',
      coupon_code: c.coupon_code || '',
      discount_value: c.discount_percentage || 15,
      coupon_description: '',
      coupon_id: c.coupon_id || '',
      is_cancelled: c.status === 'CANCELLED' || !!c.is_cancelled,
    });
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    setFormError('');
    try {
      await authApi('/api/admin/matchday', {
        method: editing ? 'PUT' : 'POST',
        body: {
          campaign_id: form.campaign_id,
          match_title: form.match_title,
          home_team: form.home_team,
          away_team: form.away_team,
          competition: form.competition,
          kickoff_at: form.kickoff_at,
          opens_at: form.opens_at,
          closes_at: form.closes_at,
          home_product_ids: form.home_product_ids,
          away_product_ids: form.away_product_ids,
          is_cancelled: form.is_cancelled,
          coupon:
            form.coupon_mode === 'existing'
              ? { mode: 'existing', coupon_id: form.coupon_id }
              : {
                  mode: 'new',
                  code: form.coupon_code,
                  discount_value: form.discount_value,
                  description: form.coupon_description,
                },
        },
      });
      setForm(null);
      await load();
    } catch (e) {
      setFormError((e as { message?: string }).message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const writeBanner =
    data?.write_configured === false
      ? 'Saving is switched off until these environment variables are added to the Vercel project: ' +
        (data.missing_write_env || []).join(', ') +
        '. You can still view campaigns.'
      : '';

  return (
    <>
      <AdminPageHead title="Matchday Campaigns">
        <button type="button" className="btn btn-gold" data-new-campaign onClick={openNew}>
          + New Campaign
        </button>
      </AdminPageHead>
      <p className="adm-banner" role="alert" data-write-banner hidden={!writeBanner}>
        {writeBanner}
      </p>
      {loadError ? (
        <p className="adm-banner" role="alert">
          {loadError}{' '}
          <button type="button" className="btn btn-line" onClick={() => void load()}>
            Try again
          </button>
        </p>
      ) : null}

      {form ? (
        <AdminFormModal
          title={editing ? 'Edit campaign' : 'New campaign'}
          error={formError}
          wide
          onClose={() => setForm(null)}
          onSubmit={() => void save()}
          footer={
            <>
              <button type="button" className="btn btn-line" onClick={() => setForm(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-gold" disabled={saving}>
                {saving ? 'Saving…' : 'Save campaign'}
              </button>
            </>
          }
        >
          <p className="adm-help">
            Home and away jerseys are saved as Matchday Campaign Products links, with side HOME or AWAY. Those links are
            the source of truth for the offer.
          </p>
          <fieldset className="adm-fs">
            <legend>Match</legend>
            <div className="adm-grid">
              <div className="field adm-wide">
                <label htmlFor="adm-title-in">Match title</label>
                <input
                  id="adm-title-in"
                  value={form.match_title}
                  onChange={(e) => setForm({ ...form, match_title: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="adm-home">Home team</label>
                <input
                  id="adm-home"
                  value={form.home_team}
                  onChange={(e) => setForm({ ...form, home_team: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="adm-away">Away team</label>
                <input
                  id="adm-away"
                  value={form.away_team}
                  onChange={(e) => setForm({ ...form, away_team: e.target.value })}
                  required
                />
              </div>
              <div className="field adm-wide">
                <label htmlFor="adm-comp">Competition</label>
                <input
                  id="adm-comp"
                  value={form.competition}
                  onChange={(e) => setForm({ ...form, competition: e.target.value })}
                />
              </div>
            </div>
          </fieldset>
          <fieldset className="adm-fs">
            <legend>
              Schedule <span>India time (IST)</span>
            </legend>
            <div className="adm-grid">
              <div className="field">
                <label htmlFor="adm-kick">Kickoff (IST)</label>
                <input
                  id="adm-kick"
                  type="datetime-local"
                  value={form.kickoff_at}
                  onChange={(e) => setForm({ ...form, kickoff_at: e.target.value })}
                  required
                />
              </div>
              <div className="adm-default">
                <button
                  type="button"
                  className="btn btn-line"
                  onClick={() =>
                    setForm({
                      ...form,
                      opens_at: shiftIst(form.kickoff_at, -5),
                      closes_at: shiftIst(form.kickoff_at, 1),
                    })
                  }
                >
                  Default window (−5d / +1d IST)
                </button>
              </div>
              <div className="field">
                <label htmlFor="adm-opens">Opens at (IST)</label>
                <input
                  id="adm-opens"
                  type="datetime-local"
                  value={form.opens_at}
                  onChange={(e) => setForm({ ...form, opens_at: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="adm-closes">Closes at (IST)</label>
                <input
                  id="adm-closes"
                  type="datetime-local"
                  value={form.closes_at}
                  onChange={(e) => setForm({ ...form, closes_at: e.target.value })}
                  required
                />
              </div>
            </div>
            {editing ? (
              <label className="adm-check adm-cancel">
                <input
                  type="checkbox"
                  checked={form.is_cancelled}
                  onChange={(e) => setForm({ ...form, is_cancelled: e.target.checked })}
                />
                <span>Cancelled: hide this campaign and switch off its offer</span>
              </label>
            ) : null}
          </fieldset>
          <fieldset className="adm-fs">
            <legend>Jerseys</legend>
            <p className="adm-help">Search and pick the jerseys for each side. Saving writes Matchday Campaign Products.</p>
            <div className="adm-pickers">
              <AdminSearchMulti
                label="Home side"
                values={form.home_product_ids}
                options={productOptions}
                placeholder="Search home jerseys or teams"
                onChange={(home_product_ids) =>
                  setForm({
                    ...form,
                    home_product_ids,
                    away_product_ids: form.away_product_ids.filter((id) => !home_product_ids.includes(id)),
                  })
                }
              />
              <AdminSearchMulti
                label="Away side"
                values={form.away_product_ids}
                options={productOptions}
                placeholder="Search away jerseys or teams"
                onChange={(away_product_ids) =>
                  setForm({
                    ...form,
                    away_product_ids,
                    home_product_ids: form.home_product_ids.filter((id) => !away_product_ids.includes(id)),
                  })
                }
              />
            </div>
          </fieldset>
          <fieldset className="adm-fs">
            <legend>Coupon</legend>
            <div className="adm-modes" role="radiogroup" aria-label="Coupon">
              <label className="adm-check">
                <input
                  type="radio"
                  name="coupon_mode"
                  checked={form.coupon_mode === 'new'}
                  onChange={() => setForm({ ...form, coupon_mode: 'new' })}
                />
                <span>Create new Matchday coupon</span>
              </label>
              <label className="adm-check">
                <input
                  type="radio"
                  name="coupon_mode"
                  checked={form.coupon_mode === 'existing'}
                  onChange={() => setForm({ ...form, coupon_mode: 'existing' })}
                />
                <span>Link existing coupon</span>
              </label>
            </div>
            {form.coupon_mode === 'new' ? (
              <div className="adm-grid">
                <div className="field">
                  <label htmlFor="adm-code">Coupon code</label>
                  <input
                    id="adm-code"
                    value={form.coupon_code}
                    onChange={(e) => setForm({ ...form, coupon_code: e.target.value.toUpperCase() })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="adm-pct">Discount %</label>
                  <input
                    id="adm-pct"
                    type="number"
                    min={1}
                    max={100}
                    value={form.discount_value}
                    onChange={(e) => setForm({ ...form, discount_value: Number(e.target.value) || 15 })}
                  />
                </div>
                <div className="field adm-wide">
                  <label htmlFor="adm-desc">Description</label>
                  <input
                    id="adm-desc"
                    value={form.coupon_description}
                    onChange={(e) => setForm({ ...form, coupon_description: e.target.value })}
                  />
                </div>
              </div>
            ) : (
              <AdminSearchSelect
                label="Existing coupon"
                value={form.coupon_id}
                emptyLabel="Choose a coupon"
                placeholder="Search coupon code"
                allowEmpty={false}
                options={(data?.coupons || []).map((c) => ({
                  value: c.coupon_id,
                  label: c.code,
                  hint: [c.coupon_type, c.discount_value != null ? c.discount_value + '%' : '', c.is_active === false ? 'inactive' : '']
                    .filter(Boolean)
                    .join(' · '),
                }))}
                onChange={(coupon_id) => setForm({ ...form, coupon_id })}
              />
            )}
          </fieldset>
        </AdminFormModal>
      ) : null}

          <div className="adm-tools">
            <label className="adm-search">
              Search
              <input
                type="search"
                data-admin-search
                placeholder="Match, team, competition or coupon"
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="adm-filters" role="group" aria-label="Filter by status" data-admin-filters>
              {(['ALL', 'ACTIVE', 'UPCOMING', 'CLOSED', 'CANCELLED'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  data-status-filter={s}
                  aria-pressed={filter === s}
                  onClick={() => setFilter(s)}
                >
                  {s === 'ALL' ? 'All' : s.charAt(0) + s.slice(1).toLowerCase()} <span data-count={s}>({counts[s]})</span>
                </button>
              ))}
            </div>
          </div>
          {loading ? (
            <AdminTableSkeleton
              columns={8}
              labels={['Match', 'Status', 'Kickoff (IST)', 'Offer window (IST)', 'Home jerseys', 'Away jerseys', 'Coupon', '']}
            />
          ) : (
            <div className="adm-list" data-admin-list aria-live="polite">
              {!filtered.length ? (
                <p className="adm-empty">
                  {(data?.campaigns || []).length
                    ? 'No campaigns match this filter.'
                    : 'No Matchday campaigns yet. Create the first one with “+ New Campaign”.'}
                </p>
              ) : (
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th scope="col">Match</th>
                      <th scope="col">Status</th>
                      <th scope="col">Kickoff (IST)</th>
                      <th scope="col">Offer window (IST)</th>
                      <th scope="col">Home jerseys</th>
                      <th scope="col">Away jerseys</th>
                      <th scope="col">Coupon</th>
                      <th scope="col">
                        <span className="sr">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((c) => (
                      <tr key={c.campaign_id} data-campaign-row={c.campaign_id}>
                        <td data-label="Match">
                          <strong className="adm-match">{c.match_title}</strong>
                          <span className="adm-sub">
                            {c.competition || ''}
                            {c.competition ? ' · ' : ''}
                            {c.campaign_id}
                          </span>
                        </td>
                        <td data-label="Status">
                          <span className={'adm-badge adm-' + String(c.status || '').toLowerCase()}>{c.status}</span>
                        </td>
                        <td data-label="Kickoff (IST)">{istLabel(c.kickoff_at)}</td>
                        <td data-label="Offer window (IST)">
                          <span className="adm-sub">Opens</span> {istLabel(c.opens_at)}
                          <br />
                          <span className="adm-sub">Closes</span> {istLabel(c.closes_at)}
                        </td>
                        <td data-label="Home jerseys">
                          <span className="adm-sub">{c.home_team}</span>
                          <JerseyList ids={c.home_product_ids} productName={productName} products={data?.products} />
                          {c.products_source === 'references' ? (
                            <span className="adm-sub">Linked in Matchday Campaign Products</span>
                          ) : (
                            <span className="adm-sub">Legacy product ids</span>
                          )}
                        </td>
                        <td data-label="Away jerseys">
                          <span className="adm-sub">{c.away_team}</span>
                          <JerseyList ids={c.away_product_ids} productName={productName} products={data?.products} />
                        </td>
                        <td data-label="Coupon">
                          {c.coupon_code ? (
                            <>
                              <span className="adm-code">{c.coupon_code}</span>{' '}
                              <span className="adm-sub">{c.discount_percentage}% off</span>
                            </>
                          ) : (
                            <span className="adm-none">No coupon</span>
                          )}
                        </td>
                        <td className="adm-actions">
                          <button type="button" className="btn btn-line" data-edit={c.campaign_id} onClick={() => openEdit(c)}>
                            View / Edit
                            <span className="sr"> {c.match_title}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
    </>
  );
}

function JerseyList({
  ids,
  productName,
  products,
}: {
  ids?: string[];
  productName: (id: string) => string;
  products?: Product[];
}) {
  if (!ids?.length) return <span className="adm-none">None linked</span>;
  return (
    <ul className="adm-jerseys">
      {ids.map((id) => {
        const p = products?.find((x) => x.product_id === id);
        return (
          <li key={id}>
            {productName(id)}
            {p ? (
              <span className={'adm-stock' + (p.in_stock ? '' : ' is-out')}>
                {p.in_stock ? p.available_stock + ' in stock' : 'Out of stock'}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
