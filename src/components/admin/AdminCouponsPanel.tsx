'use client';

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

export function AdminCouponsPanel() {
  return <CouponsBody />;
}

function CouponsBody() {
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [creators, setCreators] = useState<CreatorOption[]>([]);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [active, setActive] = useState('');
  const [form, setForm] = useState<Partial<CouponRow> | null>(null);
  const [error, setError] = useState('');

  const loadCreators = useCallback(async () => {
    try {
      const data = (await authApi('/api/admin/creators')) as { creators: CreatorOption[] };
      setCreators(data.creators || []);
    } catch {
      setCreators([]);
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
    void loadCreators();
  }, [loadCreators]);

  useEffect(() => {
    void load();
  }, [load]);

  const open = async (id: string) => {
    const data = (await authApi('/api/admin/coupons/' + encodeURIComponent(id))) as { coupon: CouponRow };
    setForm(data.coupon);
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

      <dialog className="adm-drawer" open={!!form}>
        {form ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="drawer-head">
              <h2>{form.coupon_id ? 'Edit coupon' : 'New coupon'}</h2>
              <button type="button" className="icon" aria-label="Close" onClick={() => setForm(null)}>
                ×
              </button>
            </div>
            {error ? <p className="adm-banner">{error}</p> : null}
            <CouponFormFields form={form} setForm={setForm} creators={creators} />
            <div className="adm-form-foot">
              <button type="button" className="btn btn-line" onClick={() => setForm(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-gold">
                Save coupon
              </button>
            </div>
          </form>
        ) : null}
      </dialog>
    </>
  );
}

function CouponFormFields({
  form,
  setForm,
  creators,
}: {
  form: Partial<CouponRow>;
  setForm: (f: Partial<CouponRow>) => void;
  creators: CreatorOption[];
}) {
  const startsLocal = form.starts_at?.includes('T') && !form.starts_at.includes('+')
    ? form.starts_at
    : isoToIstDatetimeLocal(form.starts_at);
  const endsLocal = form.ends_at?.includes('T') && !form.ends_at.includes('+')
    ? form.ends_at
    : isoToIstDatetimeLocal(form.ends_at);

  return (
    <div className="adm-form-body adm-grid">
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
      <p className="field adm-wide">
        <label>Eligible product ids (comma-separated)</label>
        <input
          value={form.eligible_product_ids || ''}
          onChange={(e) => setForm({ ...form, eligible_product_ids: e.target.value })}
        />
      </p>
      <p className="field">
        <label>Campaign id (matchday)</label>
        <input value={form.campaign_id || ''} onChange={(e) => setForm({ ...form, campaign_id: e.target.value })} />
      </p>
      <p className="field">
        <label>Creator</label>
        {creators.length ? (
          <select value={form.creator_id || ''} onChange={(e) => setForm({ ...form, creator_id: e.target.value })}>
            <option value="">—</option>
            {creators.map((c) => (
              <option key={c.creator_id} value={c.creator_id}>
                {c.creator_name} ({c.creator_id}){c.is_active === false ? ' [inactive]' : ''}
              </option>
            ))}
          </select>
        ) : (
          <input value={form.creator_id || ''} onChange={(e) => setForm({ ...form, creator_id: e.target.value })} />
        )}
      </p>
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