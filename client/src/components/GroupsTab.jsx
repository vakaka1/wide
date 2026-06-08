import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getGroups,
  createGroup,
  updateGroup,
  deleteGroup,
  addGroupMember,
  removeGroupMember,
  getUsers,
  getRoles,
} from '../services/api';
import { useToast } from './Toast/ToastContext';

const SearchIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
);

const FolderIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
);

export default function GroupsTab() {
  const { t } = useTranslation();
  const toast = useToast();

  const [groups, setGroups] = useState([]);
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [addMemberUserId, setAddMemberUserId] = useState('');

  const [form, setForm] = useState({ name: '', description: '', roleIds: [] });

  const loadData = useCallback(async () => {
    try {
      const [gData, uData, rData] = await Promise.all([getGroups(), getUsers(), getRoles()]);
      setGroups(gData.groups || gData || []);
      setUsers(uData.users || uData || []);
      setRoles(rData.roles || rData || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const resetForm = (group = null) => {
    if (group) {
      setForm({
        name: group.name || '',
        description: group.description || '',
        roleIds: group.roleIds || []
      });
      setSelectedGroup(group);
      setIsCreating(false);
    } else {
      setForm({ name: '', description: '', roleIds: [] });
      setSelectedGroup(null);
      setIsCreating(true);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (selectedGroup) {
        await updateGroup(selectedGroup.id || selectedGroup._id, form);
      } else {
        await createGroup(form);
      }
      toast.success(t('common.success'));
      loadData();
      setIsCreating(false);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const toggleRole = (roleId) => {
    setForm(prev => {
      const ids = [...prev.roleIds];
      const index = ids.indexOf(roleId);
      if (index > -1) ids.splice(index, 1);
      else ids.push(roleId);
      return { ...prev, roleIds: ids };
    });
  };

  const handleDelete = async (groupId) => {
    try {
      await deleteGroup(groupId);
      toast.success(t('common.success'));
      setConfirmDelete(null);
      setSelectedGroup(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleAddMember = async () => {
    if (!addMemberUserId || !selectedGroup) return;
    try {
      await addGroupMember(selectedGroup.id || selectedGroup._id, addMemberUserId);
      toast.success(t('common.success'));
      setAddMemberUserId('');
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRemoveMember = async (userId) => {
    if (!selectedGroup) return;
    try {
      await removeGroupMember(selectedGroup.id || selectedGroup._id, userId);
      toast.success(t('common.success'));
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    if (selectedGroup) {
      const updated = groups.find(
        (g) => (g.id || g._id) === (selectedGroup.id || selectedGroup._id)
      );
      if (updated) setSelectedGroup(updated);
    }
  }, [groups, selectedGroup]);

  const filtered = groups.filter((g) => {
    const term = search.toLowerCase();
    return (
      (g.name || '').toLowerCase().includes(term) ||
      (g.description || '').toLowerCase().includes(term)
    );
  });

  const members = selectedGroup?.members || [];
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
            <span className="panel-title" style={{ fontSize: 14 }}>{t('groups.title')}</span>
            <span className="badge-count">{groups.length}</span>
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
              {filtered.map(g => (
                <div 
                  key={g.id} 
                  className={`member-item ${selectedGroup?.id === g.id ? 'active-row' : ''}`}
                  onClick={() => resetForm(g)}
                  style={{ 
                    cursor: 'pointer', 
                    marginBottom: 4, 
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid transparent',
                    background: selectedGroup?.id === g.id ? 'var(--bg-tertiary)' : 'transparent',
                    display: 'flex', 
                    justifyContent: 'space-between', 
                    alignItems: 'center' 
                  }}
                >
                  <div className="member-info" style={{ minWidth: 0, flex: 1, gap: 10 }}>
                    <div className="member-avatar" style={{ width: 36, height: 36, fontSize: 14 }}>G</div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-primary)' }}>{g.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.description || '—'}</div>
                    </div>
                  </div>
                  <span className="badge-count" style={{ flexShrink: 0 }}>{(g.members || []).length}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Editor */}
      <div style={{ flex: 1, padding: '24px 32px', overflow: 'auto', background: 'var(--bg-primary)' }}>
        {(selectedGroup || isCreating) ? (
          <div style={{ maxWidth: 720 }}>
            <h3 style={{ marginBottom: 32, fontSize: 24, fontWeight: 700 }}>
              {selectedGroup ? t('groups.editGroup') : t('groups.createGroup')}
            </h3>
            
            <form onSubmit={handleSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 24 }}>
                <div className="form-group">
                  <label>{t('common.name')}</label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    required
                    placeholder="Engineering"
                  />
                </div>
                <div className="form-group">
                  <label>{t('common.description')}</label>
                  <input
                    value={form.description}
                    onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Technical department"
                  />
                </div>
              </div>

              {/* Role Selection for Group */}
              <div className="form-group" style={{ marginTop: 24 }}>
                <label style={{ marginBottom: 16, display: 'block' }}>{t('roles.assignRoles')}</label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {roles.map(role => (
                    <div 
                      key={role.id}
                      onClick={() => toggleRole(role.id)}
                      style={{
                        padding: '8px 16px',
                        borderRadius: 20,
                        background: form.roleIds.includes(role.id) ? 'var(--accent-primary)' : 'var(--bg-secondary)',
                        color: form.roleIds.includes(role.id) ? '#fff' : 'var(--text-primary)',
                        cursor: 'pointer',
                        fontSize: 12,
                        fontWeight: 600,
                        border: '1px solid var(--border-secondary)',
                        transition: 'all 0.2s'
                      }}
                    >
                      {role.system === 1 ? t(`roles.systemNames.${role.name}`, role.name) : role.name}
                    </div>
                  ))}
                </div>
              </div>

              {selectedGroup && (
                <div style={{ marginTop: 48, borderTop: '1px solid var(--border-secondary)', paddingTop: 32 }}>
                  <h4 style={{ marginBottom: 24, fontSize: 18, fontWeight: 700 }}>{t('groups.members')}</h4>
                  
                  <div style={{ display: 'flex', gap: 12, marginBottom: 32 }}>
                    <select
                      value={addMemberUserId}
                      onChange={(e) => setAddMemberUserId(e.target.value)}
                      style={{ flex: 1, height: 42, borderRadius: 10, padding: '0 16px', border: '2px solid var(--border-secondary)' }}
                    >
                      <option value="">{t('groups.selectUser')}</option>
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
                      {t('groups.addMember')}
                    </button>
                  </div>

                  <div className="member-list" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                    {members.length === 0 ? (
                      <div className="no-data" style={{ padding: 32, background: 'var(--bg-secondary)', borderRadius: 16, gridColumn: '1 / -1' }}>
                        <span>{t('groups.noMembers')}</span>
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
                {selectedGroup && (
                  <button 
                    type="button" 
                    className="btn btn-danger btn-sm"
                    onClick={() => setConfirmDelete(selectedGroup)}
                    style={{ border: '2px solid var(--accent-danger)', color: 'var(--accent-danger)', background: 'transparent' }}
                  >
                    {t('common.delete')}
                  </button>
                )}
                <div style={{ display: 'flex', gap: 12, marginLeft: 'auto' }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setSelectedGroup(null); setIsCreating(false); }} style={{ background: 'var(--bg-tertiary)' }}>
                    {t('common.cancel')}
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm" style={{ padding: '0 32px' }}>
                    {selectedGroup ? t('common.save') : t('common.create')}
                  </button>
                </div>
              </div>
            </form>
          </div>
        ) : (
          <div className="no-data" style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div style={{ opacity: 0.1, marginBottom: 24 }}><FolderIcon /></div>
            <p style={{ fontSize: 18, color: 'var(--text-tertiary)', fontWeight: 500 }}>{t('common.noData')}</p>
            <button className="btn btn-primary" style={{ marginTop: 24 }} onClick={() => resetForm()}>
              {t('groups.createGroup')}
            </button>
          </div>
        )}

        {confirmDelete && (
          <div className="panel-form confirm-dialog" style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', zIndex: 1000, margin: 0, boxShadow: 'var(--shadow-lg)', minWidth: 400, borderRadius: 24, padding: 32 }}>
            <h4 style={{ marginBottom: 12, fontSize: 18 }}>{t('common.confirm')}</h4>
            <p style={{ marginBottom: 8, color: 'var(--text-secondary)' }}>{t('groups.deleteConfirm')}</p>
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
