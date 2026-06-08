import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { getUsers, createUser, updateUser, deleteUser, getRoles, getGroups } from '../services/api';
import { useToast } from './Toast/ToastContext';
import { useAuth } from '../contexts/AuthContext';

const SearchIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
);

const UserIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
);

export default function UsersTab() {
  const { t } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();

  const [users, setUsers] = useState([]);
  const [availableRoles, setAvailableRoles] = useState([]);
  const [availableGroups, setAvailableGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const [form, setForm] = useState({
    displayName: '',
    email: '',
    password: '',
    role: 'user',
    roleIds: [],
    groupIds: [],
  });

  const hasPermission = (perm) => {
    if (!user || !user.permissions) return false;
    if (user.permissions.includes('*')) return true;
    return user.permissions.includes(perm);
  };

  const canManage = hasPermission('users:manage');

  const loadData = useCallback(async () => {
    try {
      const [uData, rData, gData] = await Promise.all([getUsers(), getRoles(), getGroups()]);
      setUsers(uData.users || uData || []);
      setAvailableRoles(rData.roles || rData || []);
      setAvailableGroups(gData.groups || gData || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const resetForm = (user = null) => {
    if (user) {
      setForm({
        displayName: user.displayName || '',
        email: user.email || '',
        password: '',
        role: user.role || 'user',
        roleIds: (user.roles || []).filter(r => r.source === 'direct').map(r => r.id),
        groupIds: (user.groups || []).map(g => g.id),
      });
      setSelectedUser(user);
      setIsCreating(false);
    } else {
      setForm({ displayName: '', email: '', password: '', role: 'user', roleIds: [], groupIds: [] });
      setSelectedUser(null);
      setIsCreating(true);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (selectedUser) {
        const payload = { ...form };
        delete payload.password;
        if (form.password) payload.password = form.password;
        await updateUser(selectedUser.id || selectedUser._id, payload);
        toast.success(t('common.success'));
      } else {
        await createUser(form);
        toast.success(t('common.success'));
      }
      loadData();
      setIsCreating(false);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const toggleRole = (roleId) => {
    if (!canManage) return;
    setForm(prev => {
      const ids = [...prev.roleIds];
      const index = ids.indexOf(roleId);
      if (index > -1) ids.splice(index, 1);
      else ids.push(roleId);
      
      const adminRole = availableRoles.find(r => r.name === 'Administrator' && r.system === 1);
      let newSystemRole = prev.role;
      if (adminRole && roleId === adminRole.id) {
        newSystemRole = ids.includes(roleId) ? 'admin' : 'user';
      }
      
      return { ...prev, roleIds: ids, role: newSystemRole };
    });
  };

  const toggleGroup = (groupId) => {
    if (!canManage) return;
    setForm(prev => {
      const ids = [...prev.groupIds];
      const index = ids.indexOf(groupId);
      if (index > -1) ids.splice(index, 1);
      else ids.push(groupId);
      return { ...prev, groupIds: ids };
    });
  };

  const handleDelete = async (userId) => {
    try {
      await deleteUser(userId);
      toast.success(t('common.success'));
      setConfirmDelete(null);
      if (selectedUser?.id === userId) setSelectedUser(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const filtered = users.filter((u) => {
    const term = search.toLowerCase();
    return (
      (u.displayName || '').toLowerCase().includes(term) ||
      (u.email || '').toLowerCase().includes(term)
    );
  });

  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'row', padding: 0, height: '100%' }}>
      {/* Left List */}
      <div style={{ flex: '0 0 240px', display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--border-primary)', background: 'var(--bg-secondary)' }}>
        <div className="panel-header" style={{ padding: '12px 16px', background: 'transparent' }}>
          <div className="panel-header-left">
            <span className="panel-title" style={{ fontSize: 14 }}>{t('users.title')}</span>
            <span className="badge-count">{users.length}</span>
          </div>
          {canManage && (
            <button className="btn btn-primary btn-sm" onClick={() => resetForm()} style={{ padding: '4px 10px', height: 28, fontSize: 12 }}>
              {t('common.create')}
            </button>
          )}
        </div>
        
        <div style={{ padding: '0 16px 12px 16px' }}>
          <div className="panel-search" style={{ width: '100%' }}>
            <span className="panel-search-icon"><SearchIcon /></span>
            <input
              placeholder={t('common.search')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: '100%', height: 32, fontSize: 13 }}
            />
          </div>
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: '0 8px 12px' }}>
          {loading ? (
            <div className="no-data"><span className="spinner" /></div>
          ) : filtered.length === 0 ? (
            <div className="no-data"><span>{t('common.noData')}</span></div>
          ) : (
            <div className="member-list">
              {filtered.map(u => (
                <div 
                  key={u.id} 
                  className={`member-item ${selectedUser?.id === u.id ? 'active-row' : ''}`}
                  onClick={() => resetForm(u)}
                  style={{ 
                    cursor: 'pointer', 
                    marginBottom: 4, 
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid transparent',
                    background: selectedUser?.id === u.id ? 'var(--bg-tertiary)' : 'transparent'
                  }}
                >
                  <div className="member-info" style={{ width: '100%', minWidth: 0, gap: 10 }}>
                    <div className="member-avatar" style={{ width: 36, height: 36, fontSize: 14 }}>
                      {(u.displayName || '?')[0].toUpperCase()}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-primary)' }}>
                        {u.displayName}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {u.email}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6, marginLeft: 46 }}>
                    {(u.roles || []).map(r => (
                      <span 
                        key={`${u.id}-${r.id}-${r.source}`} 
                        className={`badge ${r.source === 'group' ? 'badge-group' : 'badge-role'}`} 
                        style={{ fontSize: 9, padding: '1px 6px', borderRadius: 4, fontWeight: 600 }}
                      >
                         {r.system === 1 ? t(`roles.systemNames.${r.name}`, r.name) : r.name}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Editor */}
      <div style={{ flex: 1, padding: '24px 32px', overflow: 'auto', background: 'var(--bg-primary)' }}>
        {(selectedUser || isCreating) ? (
          <div style={{ maxWidth: 720 }}>
            <h3 style={{ marginBottom: 32, fontSize: 24, fontWeight: 700 }}>
              {selectedUser ? t('users.editUser') : t('users.createUser')}
            </h3>
            
            <form onSubmit={handleSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 24 }}>
                <div className="form-group">
                  <label>{t('users.displayName')}</label>
                  <input
                    value={form.displayName}
                    onChange={(e) => setForm((p) => ({ ...p, displayName: e.target.value }))}
                    required
                    disabled={!canManage}
                    placeholder="John Doe"
                  />
                </div>
                <div className="form-group">
                  <label>{t('common.email')}</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    required
                    disabled={!canManage}
                    placeholder="john@example.com"
                  />
                </div>
              </div>

              <div className="form-group" style={{ maxWidth: 350 }}>
                <label>
                  {t('common.password')}
                  {selectedUser && <span style={{ fontWeight: 400, opacity: 0.7, fontSize: 12, marginLeft: 8 }}>{t('users.passwordHint')}</span>}
                </label>
                <input
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                  {...(!selectedUser ? { required: true, minLength: 6 } : {})}
                  disabled={!canManage}
                  placeholder="••••••••"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 24, marginTop: 40 }}>
                <div className="form-group">
                  <label style={{ marginBottom: 16, display: 'block' }}>{t('common.customRoles')}</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {availableRoles.map(role => (
                      <div 
                        key={role.id}
                        onClick={() => toggleRole(role.id)}
                        style={{
                          padding: '10px 16px',
                          borderRadius: 10,
                          background: form.roleIds.includes(role.id) ? 'var(--accent-primary)' : 'var(--bg-secondary)',
                          color: form.roleIds.includes(role.id) ? '#fff' : 'var(--text-primary)',
                          cursor: canManage ? 'pointer' : 'default',
                          fontSize: 13,
                          fontWeight: 600,
                          transition: 'all 0.2s',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          border: '1px solid var(--border-secondary)',
                          opacity: !canManage && !form.roleIds.includes(role.id) ? 0.5 : 1
                        }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: 8 }}>
                          {role.system === 1 ? t(`roles.systemNames.${role.name}`, role.name) : role.name}
                        </span>
                        {form.roleIds.includes(role.id) && <span style={{ flexShrink: 0 }}>✓</span>}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="form-group">
                  <label style={{ marginBottom: 16, display: 'block' }}>{t('common.customGroups')}</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {availableGroups.map(group => (
                      <div 
                        key={group.id}
                        onClick={() => toggleGroup(group.id)}
                        style={{
                          padding: '10px 16px',
                          borderRadius: 10,
                          background: form.groupIds.includes(group.id) ? 'var(--accent-success)' : 'var(--bg-secondary)',
                          color: form.groupIds.includes(group.id) ? '#fff' : 'var(--text-primary)',
                          cursor: canManage ? 'pointer' : 'default',
                          fontSize: 13,
                          fontWeight: 600,
                          transition: 'all 0.2s',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          border: '1px solid var(--border-secondary)',
                          opacity: !canManage && !form.groupIds.includes(group.id) ? 0.5 : 1
                        }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: 8 }}>
                          {group.name}
                        </span>
                        {form.groupIds.includes(group.id) && <span style={{ flexShrink: 0 }}>✓</span>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 48, paddingTop: 32, borderTop: '1px solid var(--border-secondary)' }}>
                {selectedUser && canManage && (
                  <button 
                    type="button" 
                    className="btn btn-danger btn-sm"
                    onClick={() => setConfirmDelete(selectedUser)}
                    style={{ border: '2px solid var(--accent-danger)', color: 'var(--accent-danger)', background: 'transparent' }}
                  >
                    {t('common.delete')}
                  </button>
                )}
                <div style={{ display: 'flex', gap: 12, marginLeft: 'auto' }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setSelectedUser(null); setIsCreating(false); }} style={{ background: 'var(--bg-tertiary)' }}>
                    {t('common.cancel')}
                  </button>
                  {canManage && (
                    <button type="submit" className="btn btn-primary btn-sm" style={{ padding: '0 32px' }}>
                      {selectedUser ? t('common.save') : t('common.create')}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        ) : (
          <div className="no-data" style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div style={{ opacity: 0.1, marginBottom: 24 }}><UserIcon /></div>
            <p style={{ fontSize: 18, color: 'var(--text-tertiary)', fontWeight: 500 }}>{t('common.noData')}</p>
            {canManage && (
              <button className="btn btn-primary" style={{ marginTop: 24 }} onClick={() => resetForm()}>
                {t('users.createUser')}
              </button>
            )}
          </div>
        )}

        {confirmDelete && (
          <div className="panel-form confirm-dialog" style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', zIndex: 1000, margin: 0, boxShadow: 'var(--shadow-lg)', minWidth: 400, borderRadius: 24, padding: 32 }}>
            <h4 style={{ marginBottom: 12, fontSize: 18 }}>{t('common.confirm')}</h4>
            <p style={{ marginBottom: 8, color: 'var(--text-secondary)' }}>{t('users.deleteConfirm')}</p>
            <p style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 32, fontSize: 16 }}>{confirmDelete.displayName}</p>
            <div className="panel-form-actions" style={{ gap: 16 }}>
              <button className="btn btn-secondary btn-sm" onClick={() => setConfirmDelete(null)} style={{ flex: 1 }}>
                {t('common.cancel')}
              </button>
              <button className="btn btn-danger btn-sm" onClick={() => handleDelete(confirmDelete.id)} style={{ flex: 1, background: 'var(--accent-danger)', color: '#fff' }}>
                {t('common.delete')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
