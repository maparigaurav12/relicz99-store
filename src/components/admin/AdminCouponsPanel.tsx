'use client';

import { AdminFormModal } from '@/components/admin/AdminFormSection';
import { AdminSearchMulti, AdminSearchSelect } from '@/components/admin/AdminSearchSelect';
import { AdminPageHead, AdminTableSkeleton } from '@/components/admin/AdminShell';
import { isoToIstDatetimeLocal, istDatetimeLocalToIso } from '@/lib/admin-datetime';
import { authApi } from '@/lib/auth-client';
import { useCallback, useEffect, useState } from 'react';

type CouponRow = {
  coupon_id: string;
  code: string;
  coupon_type: string;
  discount_type: string;
  discount_value: number;
  is_active: boolean;
  campaign_id?: string;
  creator_id?: string;
  min_order_amount?: number;
  max_discount_amount?: number;
  usage_limit?: number;
  used_count?: number;
  commission_type_override?: string;
  commission_value_override?: number;
  starts_at?: string;
  ends_at?: string;
  description?: string;
  eligible_product_ids?: string;
};

type CreatorOption = { creator_id: string; creator_name: string; is_active?: boolean };
type CampaignOption = { campaign_id?: string; match_title?: string; home_team?: string; away_team?: string };
type ProductOption = { product_id: string; name?: string; team?: string };

export function AdminCouponsPanel() {
  return <CouponsBody />;
}

function CouponsBody() {
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [creators, setCreators] = useState<CreatorOption[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [active, setActive] = useState('');
  const [form, setForm] = useState<Partial<CouponRow> | null>(null);
  const [error, setError] = useState('');

  const loadLookups = useCallback(async () => {
    try {
      const data = (await authApi('/api/admin/creators')) as { creators: CreatorOption[] };
      setCreators(data.creators || []);
    } catch {
      setCreators([]);
    }
    try {
      const matchday = (await authApi('/api/admin/matchday')) as {
        campaigns?: CampaignOption[];
        products?: ProductOption[];
      };
      setCampaigns(matchday.campaigns || []);
      setProducts(matchday.products || []);
    } catch {
      setCampaigns([]);
      setProducts([]);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setListError('');
    try {
      const q = new URLSearchParams();
      if (query.trim()) q.set('q', query.trim());
      if (type) q.set('type', type);
      if (active) q.set('active', active);
      const data = (await authApi('/api/admin/coupons' + (q.size ? '?' + q.toString() : ''))) as { coupons: CouponRow[] };
      setCoupons(data.coupons || []);
    } catch (e) {
      setListError((e as { message?: string }).message || 'Coupons couldn’t load.');
    } finally {
      setLoading(false);
    }
  }, [query, type, active]);

  useEffect(() => {
    void loadLookups();
  }, [loadLookups]);

  useEffect(() => {
    void load();
  }, [load]);

  const open = async (id: string) => {
    const data = (await authApi('/api/admin/coupons/' + encodeURIComponent(id))) as { coupon: CouponRow };
    setForm({
      ...data.coupon,
      starts_at: data.coupon.starts_at ? isoToIstDatetimeLocal(data.coupon.starts_at) : data.coupon.starts_at,
      ends_at: data.coupon.ends_at ? isoToIstDatetimeLocal(data.coupon.ends_at) : data.coupon.ends_at,
    });
  };

  const save = async () => {
    if (!form?.code) return;
    setError('');
    try {
      const path = form.coupon_id ? '/api/admin/coupons/' + encodeURIComponent(form.coupon_id) : '/api/admin/coupons';
      await authApi(path, {
        method: form.coupon_id ? 'PATCH' : 'POST',
        body: {
          ...form,
          coupon_type: form.coupon_type || 'GENERAL',
          discount_type: form.discount_type || 'PERCENTAGE',
          discount_value: form.discount_value ?? 10,
          starts_at: form.starts_at ? istDatetimeLocalToIso(form.starts_at) : form.starts_at,
          ends_at: form.ends_at ? istDatetimeLocalToIso(form.ends_at) : form.ends_at,
        },
      });
      setForm(null);
      await load();
    } catch (e) {
      setError((e as { message?: string }).message || 'Save failed');
    }
  };

  return (
    <>
      <AdminPageHead title="Coupons">
        <button
          type="button"
          className="btn btn-gold"
          onClick={() => setForm({ is_active: true, coupon_type: 'GENERAL', discount_type: 'PERCENTAGE' })}
        >
          + New coupon
        </button>
      </AdminPageHead>

      {listError ? (
        <p className="adm-banner" role="alert">
          {listError}
        </p>
      ) : null}

      <div className="adm-tools">
        <label className="adm-search">
          Search
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Code" />
        </label>
        <div className="adm-filters">
          <button type="button" aria-pressed={!type} onClick={() => setType('')}>
            All types
          </button>
          {['GENERAL', 'CREATOR', 'MATCHDAY'].map((t) => (
            <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}>
              {t}
            </button>
          ))}
        </div>
        <div className="adm-filters">
          <button type="button" aria-pressed={!active} onClick={() => setActive('')}>
            Any
          </button>
          <button type="button" aria-pressed={active === '1'} onClick={() => setActive('1')}>
            Active
          </button>
          <button type="button" aria-pressed={active === '0'} onClick={() => setActive('0')}>
            Inactive
          </button>
        </div>
      </div>

      {loading ? (
        <AdminTableSkeleton columns={6} labels={['Code', 'Type', 'Discount', 'Active', 'Campaign', '']} />
      ) : !coupons.length ? (
        <p className="adm-empty">No coupons match this filter.</p>
      ) : (
      <table className="adm-table">
        <thead>
          <tr>
            <th>Code</th>
            <th>Type</th>
            <th>Discount</th>
            <th>Active</th>
            <th>Campaign</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {coupons.map((c) => (
            <tr key={c.coupon_id}>
              <td data-label="Code">
                <span className="adm-code">{c.code}</span>
                <span className="adm-sub">{c.coupon_id}</span>
              </td>
              <td data-label="Type">{c.coupon_type}</td>
              <td data-label="Discount">
                {c.discount_value}
                {c.discount_type === 'PERCENTAGE' ? '%' : ' INR'}
              </td>
              <td data-label="Active">{c.is_active ? 'Yes' : 'No'}</td>
              <td data-label="Campaign">{c.campaign_id || '—'}</td>
              <td className="adm-actions">
                <button type="button" className="btn btn-line" onClick={() => void open(c.coupon_id)}>
                  Edit
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      )}

      {form ? (
        <AdminFormModal
          title={form.coupon_id ? 'Edit coupon' : 'New coupon'}
          error={error}
          wide
          onClose={() => setForm(null)}
          onSubmit={() => void save()}
          footer={
            <>
              <button type="button" className="btn btn-line" onClick={() => setForm(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-gold">
                Save coupon
              </button>
            </>
          }
        >
          <CouponFormFields
            form={form}
            setForm={setForm}
            creators={creators}
            campaigns={campaigns}
            products={products}
          />
        </AdminFormModal>
      ) : null}
    </>
  );
}

function CouponFormFields({
  form,
  setForm,
  creators,
  campaigns,
  products,
}: {
  form: Partial<CouponRow>;
  setForm: (f: Partial<CouponRow>) => void;
  creators: CreatorOption[];
  campaigns: CampaignOption[];
  products: ProductOption[];
}) {
  const startsLocal = form.starts_at?.includes('T') && !form.starts_at.includes('+')
    ? form.starts_at
    : isoToIstDatetimeLocal(form.starts_at);
  const endsLocal = form.ends_at?.includes('T') && !form.ends_at.includes('+')
    ? form.ends_at
    : isoToIstDatetimeLocal(form.ends_at);

  const productIds = String(form.eligible_product_ids || '')
    .split(/[,;|\n]/)
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="adm-grid">
      <p className="field">
        <label>Code</label>
        <input value={form.code || ''} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} required />
      </p>
      <p className="field">
        <label>Type</label>
        <select value={form.coupon_type || 'GENERAL'} onChange={(e) => setForm({ ...form, coupon_type: e.target.value })}>
          <option value="GENERAL">General</option>
          <option value="CREATOR">Creator</option>
          <option value="MATCHDAY">Matchday</option>
        </select>
      </p>
      <p className="field">
        <label>Discount type</label>
        <select value={form.discount_type || 'PERCENTAGE'} onChange={(e) => setForm({ ...form, discount_type: e.target.value })}>
          <option value="PERCENTAGE">Percentage</option>
          <option value="FIXED">Fixed</option>
        </select>
      </p>
      <p className="field">
        <label>Discount value</label>
        <input
          type="number"
          min={1}
          value={form.discount_value ?? 10}
          onChange={(e) => setForm({ ...form, discount_value: Number(e.target.value) })}
        />
      </p>
      <p className="field">
        <label>Min order</label>
        <input
          type="number"
          min={0}
          value={form.min_order_amount ?? 0}
          onChange={(e) => setForm({ ...form, min_order_amount: Number(e.target.value) })}
        />
      </p>
      <p className="field">
        <label>Max discount cap</label>
        <input
          type="number"
          min={0}
          value={form.max_discount_amount ?? 0}
          onChange={(e) => setForm({ ...form, max_discount_amount: Number(e.target.value) })}
        />
      </p>
      <p className="field">
        <label>Usage limit (0 = unlimited)</label>
        <input
          type="number"
          min={0}
          value={form.usage_limit ?? 0}
          onChange={(e) => setForm({ ...form, usage_limit: Number(e.target.value) })}
        />
      </p>
      <p className="field">
        <label>Used count</label>
        <input type="number" readOnly value={form.used_count ?? 0} />
      </p>
      <p className="field">
        <label>Commission override type</label>
        <select
          value={form.commission_type_override || ''}
          onChange={(e) => setForm({ ...form, commission_type_override: e.target.value })}
        >
          <option value="">—</option>
          <option value="PERCENTAGE">Percentage</option>
          <option value="FIXED">Fixed</option>
        </select>
      </p>
      <p className="field">
        <label>Commission override value</label>
        <input
          type="number"
          min={0}
          value={form.commission_value_override ?? 0}
          onChange={(e) => setForm({ ...form, commission_value_override: Number(e.target.value) })}
        />
      </p>
      <div className="field adm-wide">
        <AdminSearchMulti
          label="Eligible jerseys"
          values={productIds}
          placeholder="Search jersey or team"
          options={products.map((p) => ({
            value: p.product_id,
            label: p.name || p.product_id,
            hint: [p.team, p.product_id].filter(Boolean).join(' · '),
          }))}
          onChange={(ids) => setForm({ ...form, eligible_product_ids: ids.join(',') })}
        />
      </div>
      <div className="field">
        <AdminSearchSelect
          label="Matchday campaign"
          value={form.campaign_id || ''}
          emptyLabel="No campaign"
          placeholder="Search match or campaign id"
          options={campaigns
            .filter((c) => c.campaign_id)
            .map((c) => ({
              value: c.campaign_id as string,
              label: c.match_title || (c.campaign_id as string),
              hint: [c.home_team, c.away_team, c.campaign_id].filter(Boolean).join(' · '),
            }))}
          onChange={(campaign_id) => setForm({ ...form, campaign_id })}
        />
      </div>
      <div className="field">
        <AdminSearchSelect
          label="Creator"
          value={form.creator_id || ''}
          emptyLabel="No creator"
          placeholder="Search creator"
          options={creators.map((c) => ({
            value: c.creator_id,
            label: c.creator_name,
            hint: c.creator_id + (c.is_active === false ? ' · inactive' : ''),
          }))}
          onChange={(creator_id) => setForm({ ...form, creator_id })}
        />
      </div>
      <p className="field">
        <label>Starts at (IST)</label>
        <input
          type="datetime-local"
          value={startsLocal}
          onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
        />
      </p>
      <p className="field">
        <label>Ends at (IST)</label>
        <input
          type="datetime-local"
          value={endsLocal}
          onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
        />
      </p>
      <p className="field adm-wide">
        <label>Description</label>
        <input value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </p>
      <label className="adm-check">
        <input type="checkbox" checked={form.is_active !== false} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
        Active
      </label>
    </div>
  );
}