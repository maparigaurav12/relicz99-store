'use client';

import { AdminPageHead, AdminTableSkeleton, istLabel } from '@/components/admin/AdminShell';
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
  return <UsersBody />;
}

function UsersBody() {
  const [tab, setTab] = useState<'users' | 'creators'>('users');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<UserRow[]>([]);
  const [creators, setCreators] = useState<CreatorRow[]>([]);
  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const [userDetail, setUserDetail] = useState<UserProfile | null>(null);
  const [userForm, setUserForm] = useState<Partial<UserRow> | null>(null);
  const [creatorForm, setCreatorForm] = useState<Partial<CreatorRow> | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setListError('');
    try {
      const q = new URLSearchParams();
      if (filter !== 'all') q.set('filter', filter);
      if (query.trim()) q.set('q', query.trim());
      const data = (await authApi('/api/admin/users' + (q.size ? '?' + q.toString() : ''))) as { users: UserRow[] };
      setUsers(data.users || []);
    } catch (e) {
      setListError((e as { message?: string }).message || 'Users couldn’t load.');
    } finally {
      setLoading(false);
    }
  }, [filter, query]);

  const loadCreators = useCallback(async () => {
    setLoading(true);
    setListError('');
    try {
      const q = query.trim() ? '?q=' + encodeURIComponent(query.trim()) : '';
      const data = (await authApi('/api/admin/creators' + q)) as { creators: CreatorRow[] };
      setCreators(data.creators || []);
    } catch (e) {
      setListError((e as { message?: string }).message || 'Creators couldn’t load.');
    } finally {
      setLoading(false);
    }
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

  const createUser = async () => {
    if (!userForm?.firebase_uid) return;
    setError('');
    try {
      await authApi('/api/admin/users', {
        method: 'POST',
        body: {
          ...userForm,
          role: userForm.role || 'user',
        },
      });
      setUserForm(null);
      setTab('users');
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
      <AdminPageHead title="Users & Creators">
        {tab === 'users' ? (
          <button
            type="button"
            className="btn btn-gold"
            onClick={() => setUserForm({ role: 'user' })}
          >
            + New user
          </button>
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
      </AdminPageHead>

      <div className="adm-filters adm-tabs" role="tablist" aria-label="Users or creators">
        <button type="button" role="tab" aria-selected={tab === 'users'} aria-pressed={tab === 'users'} onClick={() => setTab('users')}>
          Users
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'creators'}
          aria-pressed={tab === 'creators'}
          onClick={() => setTab('creators')}
        >
          Creators
        </button>
      </div>

      {listError ? (
        <p className="adm-banner" role="alert">
          {listError}
        </p>
      ) : null}

      <div className="adm-tools">
        <label className="adm-search">
          Search
          <input
            type="search"
            placeholder={tab === 'users' ? 'Name, email, phone or uid' : 'Creator, handle or email'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {tab === 'users' ? (
          <div className="adm-filters">
            {[
              ['all', 'All'],
              ['admin', 'Admins'],
              ['creators', 'Creators'],
              ['users', 'Shoppers'],
            ].map(([f, label]) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {loading ? (
        <AdminTableSkeleton
          columns={tab === 'users' ? 5 : 6}
          labels={
            tab === 'users'
              ? ['Name', 'Email / Phone', 'Role', 'Referral', '']
              : ['Creator', 'Type', 'Handle', 'Linked user', 'Active', '']
          }
        />
      ) : tab === 'users' ? (
        !users.length ? (
          <p className="adm-empty">No users match this filter.</p>
        ) : (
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
                <td data-label="Name">
                  {u.full_name || u.display_name || '—'}
                  {u.is_creator ? <span className="adm-badge"> Creator</span> : null}
                </td>
                <td data-label="Email / Phone">
                  {u.email}
                  <span className="adm-sub">{u.phone}</span>
                </td>
                <td data-label="Role">{u.role}</td>
                <td data-label="Referral">{u.referral_code || '—'}</td>
                <td className="adm-actions">
                  <button type="button" className="btn btn-line" onClick={() => void openUser(u.firebase_uid)}>
                    View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        )
      ) : !creators.length ? (
        <p className="adm-empty">No creators yet.</p>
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
                <td data-label="Creator">
                  <strong>{c.creator_name}</strong>
                  <span className="adm-sub">{c.creator_id}</span>
                </td>
                <td data-label="Type">{c.creator_type}</td>
                <td data-label="Handle">{c.handle || '—'}</td>
                <td data-label="Linked user">{c.auth_uid || '—'}</td>
                <td data-label="Active">{c.is_active === false ? 'No' : 'Yes'}</td>
                <td className="adm-actions">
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
              <button type="button" className="icon" aria-label="Close" onClick={() => setSelectedUser(null)}>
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
              <button type="button" className="btn btn-line" onClick={() => setSelectedUser(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-gold">
                Save user
              </button>
            </div>
          </form>
        ) : null}
      </dialog>

      <dialog className="adm-drawer" open={!!userForm}>
        {userForm ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void createUser();
            }}
          >
            <div className="drawer-head">
              <h2>New user</h2>
              <button type="button" className="icon" aria-label="Close" onClick={() => setUserForm(null)}>
                ×
              </button>
            </div>
            {error ? <p className="adm-banner">{error}</p> : null}
            <div className="adm-form-body adm-grid">
              <p className="adm-help adm-wide">
                Create a store user record. Use the Firebase uid from the account that will sign in.
              </p>
              <p className="field adm-wide">
                <label>Firebase uid</label>
                <input
                  value={userForm.firebase_uid || ''}
                  onChange={(e) => setUserForm({ ...userForm, firebase_uid: e.target.value })}
                  required
                />
              </p>
              <p className="field">
                <label>Full name</label>
                <input
                  value={userForm.full_name || ''}
                  onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })}
                />
              </p>
              <p className="field">
                <label>Display name</label>
                <input
                  value={userForm.display_name || ''}
                  onChange={(e) => setUserForm({ ...userForm, display_name: e.target.value })}
                />
              </p>
              <p className="field">
                <label>Email</label>
                <input
                  type="email"
                  value={userForm.email || ''}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                />
              </p>
              <p className="field">
                <label>Phone</label>
                <input value={userForm.phone || ''} onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })} />
              </p>
              <p className="field">
                <label>Role</label>
                <select
                  value={userForm.role || 'user'}
                  onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                >
                  <option value="user">user</option>
                  <option value="admin">admin</option>
                </select>
              </p>
            </div>
            <div className="adm-form-foot">
              <button type="button" className="btn btn-line" onClick={() => setUserForm(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-gold">
                Create user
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
              <button type="button" className="icon" aria-label="Close" onClick={() => setCreatorForm(null)}>
                ×
              </button>
            </div>
            {error ? <p className="adm-banner">{error}</p> : null}
            <CreatorFormFields form={creatorForm} setForm={setCreatorForm} />
            <div className="adm-form-foot">
              <button type="button" className="btn btn-line" onClick={() => setCreatorForm(null)}>
                Cancel
              </button>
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