'use client';

import { AdminShell, istLabel } from '@/components/admin/AdminShell';
import { authApi } from '@/lib/auth-client';
import { useCallback, useEffect, useState } from 'react';

type UserRow = {
  firebase_uid: string;
  email?: string;
  phone?: string;
  full_name?: string;
  display_name?: string;
  role?: string;
  referral_code?: string;
  is_creator?: boolean;
};

type CreatorRow = {
  creator_id?: string;
  creator_name: string;
  creator_type?: string;
  handle?: string;
  email?: string;
  phone?: string;
  default_discount_type?: string;
  default_discount_value?: number;
  commission_type?: string;
  commission_value?: number;
  payout_upi?: string;
  payout_bank_details?: string;
  notes?: string;
  is_active?: boolean;
  auth_uid?: string;
};

type UserProfile = Record<string, unknown> & {
  creator?: CreatorRow | null;
};

export function AdminUsersPanel() {
  return (
    <AdminShell title="Users & Creators" probeUrl="/api/admin/users">
      {() => <UsersBody />}
    </AdminShell>
  );
}

function UsersBody() {
  const [tab, setTab] = useState<'users' | 'creators'>('users');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<UserRow[]>([]);
  const [creators, setCreators] = useState<CreatorRow[]>([]);
  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const [userDetail, setUserDetail] = useState<UserProfile | null>(null);
  const [creatorForm, setCreatorForm] = useState<Partial<CreatorRow> | null>(null);
  const [error, setError] = useState('');

  const loadUsers = useCallback(async () => {
    const q = new URLSearchParams();
    if (filter !== 'all') q.set('filter', filter);
    if (query.trim()) q.set('q', query.trim());
    const data = (await authApi('/api/admin/users' + (q.size ? '?' + q.toString() : ''))) as { users: UserRow[] };
    setUsers(data.users || []);
  }, [filter, query]);

  const loadCreators = useCallback(async () => {
    const q = query.trim() ? '?q=' + encodeURIComponent(query.trim()) : '';
    const data = (await authApi('/api/admin/creators' + q)) as { creators: CreatorRow[] };
    setCreators(data.creators || []);
  }, [query]);

  useEffect(() => {
    if (tab === 'users') void loadUsers();
    else void loadCreators();
  }, [tab, loadUsers, loadCreators]);

  const openUser = async (uid: string) => {
    setSelectedUser(uid);
    const data = (await authApi('/api/admin/users/' + encodeURIComponent(uid))) as { profile: UserProfile };
    setUserDetail(data.profile);
  };

  const saveUser = async () => {
    if (!selectedUser || !userDetail) return;
    setError('');
    try {
      await authApi('/api/admin/users/' + encodeURIComponent(selectedUser), { method: 'PATCH', body: userDetail });
      setSelectedUser(null);
      await loadUsers();
    } catch (e) {
      setError((e as { message?: string }).message || 'Save failed');
    }
  };

  const saveCreator = async () => {
    if (!creatorForm?.creator_name) return;
    setError('');
    try {
      const path = creatorForm.creator_id
        ? '/api/admin/creators/' + encodeURIComponent(creatorForm.creator_id)
        : '/api/admin/creators';
      await authApi(path, {
        method: creatorForm.creator_id ? 'PATCH' : 'POST',
        body: {
          ...creatorForm,
          creator_type: creatorForm.creator_type || 'INFLUENCER',
          commission_type: creatorForm.commission_type || 'PERCENTAGE',
          commission_value: creatorForm.commission_value ?? 0,
          default_discount_type: creatorForm.default_discount_type || '',
          default_discount_value: creatorForm.default_discount_value ?? 0,
        },
      });
      setCreatorForm(null);
      await loadCreators();
    } catch (e) {
      setError((e as { message?: string }).message || 'Save failed');
    }
  };

  return (
    <>
      <div className="adm-filters" style={{ marginBottom: '1rem' }}>
        <button type="button" aria-pressed={tab === 'users'} onClick={() => setTab('users')}>
          Users
        </button>
        <button type="button" aria-pressed={tab === 'creators'} onClick={() => setTab('creators')}>
          Creators
        </button>
      </div>

      <div className="adm-tools">
        <label className="adm-search">
          Search
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {tab === 'users' ? (
          <div className="adm-filters">
            {['all', 'admin', 'creators', 'users'].map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f}
              </button>
            ))}
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-gold"
            onClick={() =>
              setCreatorForm({
                is_active: true,
                creator_type: 'INFLUENCER',
                commission_type: 'PERCENTAGE',
                commission_value: 0,
              })
            }
          >
            + New creator
          </button>
        )}
      </div>

      {tab === 'users' ? (
        <table className="adm-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email / Phone</th>
              <th>Role</th>
              <th>Referral</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.firebase_uid}>
                <td>
                  {u.full_name || u.display_name || '—'}
                  {u.is_creator ? <span className="adm-badge"> Creator</span> : null}
                </td>
                <td>
                  {u.email}
                  <span className="adm-sub">{u.phone}</span>
                </td>
                <td>{u.role}</td>
                <td>{u.referral_code || '—'}</td>
                <td>
                  <button type="button" className="btn btn-line" onClick={() => void openUser(u.firebase_uid)}>
                    View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <table className="adm-table">
          <thead>
            <tr>
              <th>Creator</th>
              <th>Type</th>
              <th>Handle</th>
              <th>Linked user</th>
              <th>Active</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {creators.map((c) => (
              <tr key={c.creator_id}>
                <td>
                  <strong>{c.creator_name}</strong>
                  <span className="adm-sub">{c.creator_id}</span>
                </td>
                <td>{c.creator_type}</td>
                <td>{c.handle || '—'}</td>
                <td>{c.auth_uid || '—'}</td>
                <td>{c.is_active === false ? 'No' : 'Yes'}</td>
                <td>
                  <button type="button" className="btn btn-line" onClick={() => setCreatorForm({ ...c })}>
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <dialog className="adm-drawer" open={!!selectedUser && !!userDetail}>
        {userDetail ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveUser();
            }}
          >
            <div className="drawer-head">
              <h2>User {String(userDetail.firebase_uid || '')}</h2>
              <button type="button" onClick={() => setSelectedUser(null)}>
                ×
              </button>
            </div>
            {error ? <p className="adm-banner">{error}</p> : null}
            <div className="adm-form-body adm-grid">
              <UserField label="Role" name="role" value={userDetail} onChange={setUserDetail} as="select" options={['user', 'admin']} />
              <UserField label="Email" name="email" value={userDetail} onChange={setUserDetail} />
              <UserField label="Phone" name="phone" value={userDetail} onChange={setUserDetail} />
              <UserField label="Full name" name="full_name" value={userDetail} onChange={setUserDetail} />
              <UserField label="Display name" name="display_name" value={userDetail} onChange={setUserDetail} />
              <UserField label="Default pincode" name="default_pincode" value={userDetail} onChange={setUserDetail} />
              <UserField label="Birthday" name="birthday" value={userDetail} onChange={setUserDetail} />
              <p className="field">
                <label>Referral code</label>
                <input readOnly value={String(userDetail.referral_code || '—')} />
              </p>
              <p className="field">
                <label>Referred by (uid)</label>
                <input readOnly value={String(userDetail.referred_by_uid || '—')} />
              </p>
              <p className="field">
                <label>Joined (IST)</label>
                <input readOnly value={istLabel(String(userDetail.created_at || ''))} />
              </p>
              <p className="field adm-wide">
                <label>Linked creator</label>
                <input
                  readOnly
                  value={
                    userDetail.creator
                      ? `${userDetail.creator.creator_name} (${userDetail.creator.creator_id})`
                      : '—'
                  }
                />
              </p>
              <p className="adm-help adm-wide">
                Store credit: ₹{String(userDetail.store_credit ?? 0)} · Orders: {String(userDetail.order_count ?? 0)}
              </p>
            </div>
            <div className="adm-form-foot">
              <button type="submit" className="btn btn-gold">
                Save user
              </button>
            </div>
          </form>
        ) : null}
      </dialog>

      <dialog className="adm-drawer" open={!!creatorForm}>
        {creatorForm ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveCreator();
            }}
          >
            <div className="drawer-head">
              <h2>{creatorForm.creator_id ? 'Edit creator' : 'New creator'}</h2>
              <button type="button" onClick={() => setCreatorForm(null)}>
                ×
              </button>
            </div>
            {error ? <p className="adm-banner">{error}</p> : null}
            <CreatorFormFields form={creatorForm} setForm={setCreatorForm} />
            <div className="adm-form-foot">
              <button type="submit" className="btn btn-gold">
                Save creator
              </button>
            </div>
          </form>
        ) : null}
      </dialog>
    </>
  );
}

function UserField({
  label,
  name,
  value,
  onChange,
  as,
  options,
}: {
  label: string;
  name: string;
  value: Record<string, unknown>;
  onChange: (v: Record<string, unknown>) => void;
  as?: 'select';
  options?: string[];
}) {
  return (
    <p className="field">
      <label>{label}</label>
      {as === 'select' && options ? (
        <select value={String(value[name] || 'user')} onChange={(e) => onChange({ ...value, [name]: e.target.value })}>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input value={String(value[name] || '')} onChange={(e) => onChange({ ...value, [name]: e.target.value })} />
      )}
    </p>
  );
}

function CreatorFormFields({
  form,
  setForm,
}: {
  form: Partial<CreatorRow>;
  setForm: (f: Partial<CreatorRow>) => void;
}) {
  return (
    <div className="adm-form-body adm-grid">
      <p className="field">
        <label>Name</label>
        <input value={form.creator_name || ''} onChange={(e) => setForm({ ...form, creator_name: e.target.value })} required />
      </p>
      <p className="field">
        <label>Type</label>
        <select value={form.creator_type || 'INFLUENCER'} onChange={(e) => setForm({ ...form, creator_type: e.target.value })}>
          <option value="INFLUENCER">Influencer</option>
          <option value="AMBASSADOR">Ambassador</option>
          <option value="PARTNER">Partner</option>
        </select>
      </p>
      <p className="field">
        <label>Handle</label>
        <input value={form.handle || ''} onChange={(e) => setForm({ ...form, handle: e.target.value })} />
      </p>
      <p className="field">
        <label>Linked Firebase uid</label>
        <input value={form.auth_uid || ''} onChange={(e) => setForm({ ...form, auth_uid: e.target.value })} />
      </p>
      <p className="field">
        <label>Email</label>
        <input value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      </p>
      <p className="field">
        <label>Phone</label>
        <input value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
      </p>
      <p className="field">
        <label>Default discount type</label>
        <select
          value={form.default_discount_type || ''}
          onChange={(e) => setForm({ ...form, default_discount_type: e.target.value })}
        >
          <option value="">—</option>
          <option value="PERCENTAGE">Percentage</option>
          <option value="FIXED">Fixed</option>
        </select>
      </p>
      <p className="field">
        <label>Default discount value</label>
        <input
          type="number"
          min={0}
          value={form.default_discount_value ?? 0}
          onChange={(e) => setForm({ ...form, default_discount_value: Number(e.target.value) })}
        />
      </p>
      <p className="field">
        <label>Commission type</label>
        <select
          value={form.commission_type || 'PERCENTAGE'}
          onChange={(e) => setForm({ ...form, commission_type: e.target.value })}
        >
          <option value="PERCENTAGE">Percentage</option>
          <option value="FIXED">Fixed</option>
        </select>
      </p>
      <p className="field">
        <label>Commission value</label>
        <input
          type="number"
          min={0}
          value={form.commission_value ?? 0}
          onChange={(e) => setForm({ ...form, commission_value: Number(e.target.value) })}
          required
        />
      </p>
      <p className="field adm-wide">
        <label>Payout UPI</label>
        <input value={form.payout_upi || ''} onChange={(e) => setForm({ ...form, payout_upi: e.target.value })} />
      </p>
      <p className="field adm-wide">
        <label>Payout bank details</label>
        <textarea
          rows={2}
          value={form.payout_bank_details || ''}
          onChange={(e) => setForm({ ...form, payout_bank_details: e.target.value })}
        />
      </p>
      <p className="field adm-wide">
        <label>Notes</label>
        <textarea rows={2} value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
      </p>
      <label className="adm-check">
        <input type="checkbox" checked={form.is_active !== false} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
        Active
      </label>
    </div>
  );
}