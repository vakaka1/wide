import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getRoles,
  createRole,
  updateRole,
  deleteRole,
  addRoleMember,
  removeRoleMember,
  getUsers,
} from '../services/api';
import { useToast } from './Toast/ToastContext';

const SearchIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
);

const RoleIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
);

export default function RolesTab() {
  const { t } = useTranslation();
  const toast = useToast();

  const [roles, setRoles] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedRole, setSelectedRole] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [addMemberUserId, setAddMemberUserId] = useState('');

  const [form, setForm] = useState({ name: '', description: '', permissions: '' });

  const loadData = useCallback(async () => {
    try {
      const [rData, uData] = await Promise.all([getRoles(), getUsers()]);
      setRoles(rData.roles || rData || []);
      setUsers(uData.users || uData || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const resetForm = (role = null) => {
    if (role) {
      setForm({
        name: role.name || '',
        description: role.description || '',
        permissions: role.permissions || ''
      });
      setSelectedRole(role);
      setIsCreating(false);
    } else {
      setForm({ name: '', description: '', permissions: '' });
      setSelectedRole(null);
      setIsCreating(true);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (selectedRole) {
        await updateRole(selectedRole.id || selectedRole._id, form);
      } else {
        await createRole(form);
      }
      toast.success(t('common.success'));
      loadData();
      setIsCreating(false);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (roleId) => {
    try {
      await deleteRole(roleId);
      toast.success(t('common.success'));
      setConfirmDelete(null);
      setSelectedRole(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleAddMember = async () => {
    if (!addMemberUserId || !selectedRole) return;
    try {
      await addRoleMember(selectedRole.id || selectedRole._id, addMemberUserId);
      toast.success(t('common.success'));
      setAddMemberUserId('');
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRemoveMember = async (userId) => {
    if (!selectedRole) return;
    try {
      await removeRoleMember(selectedRole.id || selectedRole._id, userId);
      toast.success(t('common.success'));
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    if (selectedRole) {
      const updated = roles.find(
        (r) => (r.id || r._id) === (selectedRole.id || selectedRole._id)
      );
      if (updated) setSelectedRole(updated);
    }
  }, [roles, selectedRole]);

  const filtered = roles.filter((r) => {
    const term = search.toLowerCase();
    const localizedName = r.system === 1 ? t(`roles.systemNames.${r.name}`, r.name).toLowerCase() : r.name.toLowerCase();
    const localizedDesc = r.system === 1 ? t(`roles.systemDescriptions.${r.name}`, r.description).toLowerCase() : (r.description || '').toLowerCase();
    return (
      localizedName.includes(term) ||
      localizedDesc.includes(term)
    );
  });

  const members = selectedRole?.members || [];
  const memberIds = members.map((m) => (typeof m === 'string' ? m : m.id || m._id || m.userId));
  const availableUsers = users.filter(
    (u) => !memberIds.includes(u.id || u._id)
  );

  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'row', padding: 0, height: '100%' }}>
      {/* Left List */}
      <div style={{ flex: '0 0 240px', display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--border-primary)', background: 'var(--bg-secondary)' }}>
        <div className="panel-header" style={{ padding: '12px 16px', background: 'transparent' }}>
          <div className="panel-header-left">
            <span className="panel-title" style={{ fontSize: 14 }}>{t('roles.title')}</span>
            <span className="badge-count">{roles.length}</span>
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => resetForm()} style={{ padding: '4px 10px', height: 28, fontSize: 12 }}>
            {t('common.create')}
          </button>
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
              {filtered.map(r => (
                <div 
                  key={r.id} 
                  className={`member-item ${selectedRole?.id === r.id ? 'active-row' : ''}`}
                  onClick={() => resetForm(r)}
                  style={{ 
                    cursor: 'pointer', 
                    marginBottom: 4, 
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid transparent',
                    background: selectedRole?.id === r.id ? 'var(--bg-tertiary)' : 'transparent',
                    display: 'flex', 
                    justifyContent: 'space-between', 
                    alignItems: 'center' 
                  }}
                >
                  <div className="member-info" style={{ minWidth: 0, flex: 1, gap: 10 }}>
                    <div className="member-avatar" style={{ 
                      width: 36, 
                      height: 36, 
                      fontSize: 14,
                      background: r.system ? 'var(--accent-primary)' : 'var(--bg-tertiary)', 
                      color: r.system ? '#fff' : 'var(--accent-primary)' 
                    }}>
                      {r.system ? 'S' : 'C'}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-primary)' }}>
                        {r.system === 1 ? t(`roles.systemNames.${r.name}`, r.name) : r.name}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {r.system === 1 ? t(`roles.systemDescriptions.${r.name}`, r.description) : r.description || '—'}
                      </div>
                    </div>
                  </div>
                  <span className="badge-count" style={{ flexShrink: 0 }}>{(r.members || []).length}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Editor */}
      <div style={{ flex: 1, padding: '24px 32px', overflow: 'auto', background: 'var(--bg-primary)' }}>
        {(selectedRole || isCreating) ? (
          <div style={{ maxWidth: 720 }}>
            <h3 style={{ marginBottom: 32, fontSize: 24, fontWeight: 700 }}>
              {selectedRole ? t('roles.editRole') : t('roles.createRole')}
            </h3>
            
            <form onSubmit={handleSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 24 }}>
                <div className="form-group">
                  <label>{t('common.name')}</label>
                  <input
                    value={selectedRole?.system === 1 ? t(`roles.systemNames.${selectedRole.name}`, selectedRole.name) : form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    required
                    disabled={selectedRole?.system === 1}
                    placeholder="Project Manager"
                  />
                </div>
                <div className="form-group">
                  <label>{t('common.permissions')}</label>
                  <input
                    value={form.permissions}
                    onChange={(e) => setForm((p) => ({ ...p, permissions: e.target.value }))}
                    placeholder={t('roles.permissionsPlaceholder')}
                    disabled={selectedRole?.system === 1}
                  />
                </div>
              </div>
              <div className="form-group" style={{ marginTop: 8 }}>
                <label>{t('common.description')}</label>
                <textarea
                  value={selectedRole?.system === 1 ? t(`roles.systemDescriptions.${selectedRole.name}`, selectedRole.description) : form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  rows={2}
                  style={{ resize: 'vertical', minHeight: 80 }}
                  disabled={selectedRole?.system === 1}
                  placeholder="Describe the responsibilities of this role..."
                />
              </div>

              {selectedRole && (
                <div style={{ marginTop: 48, borderTop: '1px solid var(--border-secondary)', paddingTop: 32 }}>
                  <h4 style={{ marginBottom: 24, fontSize: 18, fontWeight: 700 }}>{t('roles.members')}</h4>
                  
                  <div style={{ display: 'flex', gap: 12, marginBottom: 32 }}>
                    <select
                      value={addMemberUserId}
                      onChange={(e) => setAddMemberUserId(e.target.value)}
                      style={{ flex: 1, height: 42, borderRadius: 10, padding: '0 16px', border: '2px solid var(--border-secondary)' }}
                    >
                      <option value="">{t('roles.selectUser')}</option>
                      {availableUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.displayName} ({u.email})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleAddMember}
                      disabled={!addMemberUserId}
                      style={{ height: 42, padding: '0 24px' }}
                    >
                      {t('roles.addMember')}
                    </button>
                  </div>

                  <div className="member-list" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                    {members.length === 0 ? (
                      <div className="no-data" style={{ padding: 32, background: 'var(--bg-secondary)', borderRadius: 16, gridColumn: '1 / -1' }}>
                        <span>{t('roles.noMembers')}</span>
                      </div>
                    ) : (
                      members.map((member) => {
                        const memberId = typeof member === 'string' ? member : member.id || member._id || member.userId;
                        const memberUser = typeof member === 'object' && member.displayName ? member : users.find((u) => u.id === memberId);
                        return (
                          <div key={memberId} className="member-item" style={{ background: 'var(--bg-secondary)', padding: '10px 14px', borderRadius: 12, border: '1px solid var(--border-secondary)', display: 'flex', alignItems: 'center' }}>
                            <div className="member-info" style={{ minWidth: 0, flex: 1, gap: 10 }}>
                              <div className="member-avatar" style={{ width: 32, height: 32, fontSize: 12 }}>{(memberUser?.displayName || '?')[0].toUpperCase()}</div>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{memberUser?.displayName || memberId}</div>
                                <div style={{ fontSize: 11, color: 'var(--text-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{memberUser?.email || ''}</div>
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ color: 'var(--accent-danger)', padding: 4, width: 28, height: 28, minWidth: 28 }}
                              onClick={() => handleRemoveMember(memberId)}
                            >
                              ✕
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 48, paddingTop: 32, borderTop: '1px solid var(--border-secondary)' }}>
                {(selectedRole && !selectedRole.system) && (
                  <button 
                    type="button" 
                    className="btn btn-danger btn-sm"
                    onClick={() => setConfirmDelete(selectedRole)}
                    style={{ border: '2px solid var(--accent-danger)', color: 'var(--accent-danger)', background: 'transparent' }}
                  >
                    {t('common.delete')}
                  </button>
                )}
                <div style={{ display: 'flex', gap: 12, marginLeft: 'auto' }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setSelectedRole(null); setIsCreating(false); }} style={{ background: 'var(--bg-tertiary)' }}>
                    {t('common.cancel')}
                  </button>
                  {!selectedRole?.system && (
                    <button type="submit" className="btn btn-primary btn-sm" style={{ padding: '0 32px' }}>
                      {selectedRole ? t('common.save') : t('common.create')}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        ) : (
          <div className="no-data" style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div style={{ opacity: 0.1, marginBottom: 24 }}><RoleIcon /></div>
            <p style={{ fontSize: 18, color: 'var(--text-tertiary)', fontWeight: 500 }}>{t('common.noData')}</p>
            <button className="btn btn-primary" style={{ marginTop: 24 }} onClick={() => resetForm()}>
              {t('roles.createRole')}
            </button>
          </div>
        )}

        {confirmDelete && (
          <div className="panel-form confirm-dialog" style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', zIndex: 1000, margin: 0, boxShadow: 'var(--shadow-lg)', minWidth: 400, borderRadius: 24, padding: 32 }}>
            <h4 style={{ marginBottom: 12, fontSize: 18 }}>{t('common.confirm')}</h4>
            <p style={{ marginBottom: 8, color: 'var(--text-secondary)' }}>{t('roles.deleteConfirm')}</p>
            <p style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 32, fontSize: 16 }}>{confirmDelete.name}</p>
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
