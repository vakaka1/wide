import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { getProjects, getProjectContent, createProject, deleteProject, updateProject, addProjectMember, removeProjectMember, getUsers, getProjectLogs } from '../services/api';
import { useToast } from './Toast/ToastContext';
import { useAuth } from '../contexts/AuthContext';
import { useWindowManager } from './WindowManager/WindowManager';
import { hasPermission } from '../utils/permissions';
import FolderBrowserDialog from './FolderBrowserDialog';

const EditIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
);

const TrashIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
);

const FolderIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
);

const PlusIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
);

const BackIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5"></path><polyline points="12 19 5 12 12 5"></polyline></svg>
);

const ShareIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path><polyline points="16 6 12 2 8 6"></polyline><line x1="12" y1="2" x2="12" y2="15"></line></svg>
);

const FileIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><polyline points="13 2 13 9 20 9"></polyline></svg>
);

const GitIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"></path></svg>
);

const LayoutIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
);

const LocalFolderIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
);

const WarningIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
);

const CheckIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
);

const TypeCard = ({ title, desc, icon, checked, disabled, onChange }) => (
  <label style={{ 
    display: 'flex', 
    alignItems: 'flex-start', 
    gap: 12, 
    padding: '16px 20px', 
    border: `2px solid ${checked ? 'var(--accent-primary)' : 'var(--border-primary)'}`, 
    borderRadius: 12, 
    cursor: disabled ? 'not-allowed' : 'pointer', 
    background: checked ? 'var(--bg-tertiary)' : 'var(--bg-secondary)',
    opacity: disabled ? 0.6 : 1,
    transition: 'all 0.2s ease',
    position: 'relative',
    overflow: 'hidden',
    userSelect: 'none'
  }}>
    {!disabled && <input type="radio" checked={checked} onChange={onChange} style={{ display: 'none' }} />}
    <div style={{ 
      color: checked ? 'var(--accent-primary)' : 'var(--text-secondary)', 
      background: checked ? 'var(--bg-secondary)' : 'var(--bg-primary)',
      padding: 10,
      borderRadius: 10,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0
    }}>
      {icon}
    </div>
    <div style={{ flex: 1 }}>
      <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', marginBottom: 2 }}>{title}</div>
      <div style={{ fontSize: 12, color: 'var(--text-tertiary)', lineHeight: 1.4 }}>{desc}</div>
    </div>
    {checked && (
      <div style={{ 
        position: 'absolute', 
        top: 12, 
        right: 12, 
        color: 'var(--accent-primary)' 
      }}>
        <CheckIcon />
      </div>
    )}
  </label>
);

export default function ProjectsWindow({ initialCreate = false, windowId }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();
  const { closeWindow } = useWindowManager();
  const navigate = useNavigate();
  
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingContent, setLoadingContent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(initialCreate);
  const [createStep, setCreateStep] = useState(1);
  const [formData, setFormData] = useState({ name: '', description: '', type: 'empty', gitUrl: '', localPath: '' });
  const [localWarningPending, setLocalWarningPending] = useState(false);
  const [showFolderBrowser, setShowFolderBrowser] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState(null);
  const [projectLogsMap, setProjectLogsMap] = useState({});
  
  // Edit Modal state
  const [projectToEdit, setProjectToEdit] = useState(null);
  const [editFormData, setEditFormData] = useState({ name: '', description: '' });

  // Share Modal state
  const [shareProject, setShareProject] = useState(null);
  const [companyUsers, setCompanyUsers] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('');

  const fetchProjects = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await getProjects();
      setProjects(res.projects || []);
    } catch (err) {
      console.error(err);
      if (!silent) toast.error(err.message || t('projects.fetchError'));
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  useEffect(() => {
    const refreshSilently = () => fetchProjects(true);
    const intervalId = window.setInterval(refreshSilently, 3000);

    window.addEventListener('focus', refreshSilently);
    window.addEventListener('projectsUpdated', refreshSilently);
    document.addEventListener('visibilitychange', refreshSilently);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshSilently);
      window.removeEventListener('projectsUpdated', refreshSilently);
      document.removeEventListener('visibilitychange', refreshSilently);
    };
  }, []);

  // Poll for creating projects using setTimeout
  useEffect(() => {
    let timeoutId;
    let isMounted = true;
    
    const poll = async () => {
      if (!isMounted) return;
      try {
        const res = await getProjects();
        const currentProjects = res.projects || [];
        if (isMounted) setProjects(currentProjects);
        
        const creatingProjects = currentProjects.filter(p => p.status === 'creating');
        if (creatingProjects.length > 0) {
          const logsData = await Promise.all(
            creatingProjects.map(p => getProjectLogs(p.id).catch(() => ({ logs: [] })))
          );
          
          if (isMounted) {
            setProjectLogsMap(prev => {
              const nextMap = { ...prev };
              creatingProjects.forEach((p, i) => {
                if (logsData[i] && logsData[i].logs) {
                  nextMap[p.id] = logsData[i].logs;
                }
              });
              return nextMap;
            });
            timeoutId = setTimeout(poll, 1000);
          }
        }
      } catch (err) {
        console.error('Polling error:', err);
        if (isMounted) {
          timeoutId = setTimeout(poll, 2000);
        }
      }
    };

    if (projects.some(p => p.status === 'creating')) {
      poll(); // Call immediately instead of waiting
    }

    return () => {
      isMounted = false;
      clearTimeout(timeoutId);
    };
  }, [projects.some(p => p.status === 'creating')]);

  // Protect against accidental close when submitting
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isSubmitting) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isSubmitting]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!formData.name || isSubmitting) return;
    if (formData.type === 'git' && !formData.gitUrl) return;
    if (formData.type === 'local' && !formData.localPath) return;

    try {
      setIsSubmitting(true);
      await createProject(formData);
      toast.success(t('projects.createSuccess'));
      
      window.dispatchEvent(new CustomEvent('projectsUpdated'));
      
      if (initialCreate && windowId) {
        closeWindow(windowId);
      } else {
        setShowCreateForm(false);
        setCreateStep(1);
        setFormData({ name: '', description: '', type: 'empty', gitUrl: '' });
        fetchProjects(true);
      }
    } catch (err) {
      console.error(err);
      toast.error(err.message || t('projects.createError'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmDeleteProject = async () => {
    if (!projectToDelete) return;
    try {
      await deleteProject(projectToDelete.id);
      toast.success(t('common.success'));
      // Optimistically remove project from state
      setProjects(prev => prev.filter(p => p.id !== projectToDelete.id));
      setProjectToDelete(null);
      window.dispatchEvent(new CustomEvent('projectsUpdated'));
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Failed to delete project');
      setProjectToDelete(null);
    }
  };

  const handleOpenEdit = (project) => {
    setProjectToEdit(project);
    setEditFormData({ name: project.name, description: project.description || '' });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editFormData.name || isSubmitting) return;

    try {
      setIsSubmitting(true);
      await updateProject(projectToEdit.id, editFormData);
      toast.success(t('common.success'));
      setProjectToEdit(null);
      fetchProjects(true);
      window.dispatchEvent(new CustomEvent('projectsUpdated'));
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Failed to update project');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenShare = async (project) => {
    try {
      const res = await getUsers();
      setCompanyUsers(res.users || []);
      setShareProject(project);
    } catch (err) {
      toast.error('Failed to load users');
    }
  };

  const handleAddMember = async () => {
    if (!selectedUserId || !shareProject) return;
    try {
      await addProjectMember(shareProject.id, selectedUserId);
      toast.success(t('projects.accessAdded'));
      setSelectedUserId('');
      fetchProjects(true);
      window.dispatchEvent(new CustomEvent('projectsUpdated'));
      const addedUser = companyUsers.find(u => u.id === Number(selectedUserId));
      if (addedUser) {
        setShareProject({
          ...shareProject,
          members: [...shareProject.members, { user: addedUser }]
        });
      }
    } catch (err) {
      toast.error(err.message || 'Failed to add member');
    }
  };

  const handleRemoveMember = async (userId) => {
    try {
      await removeProjectMember(shareProject.id, userId);
      toast.success(t('projects.accessRemoved'));
      fetchProjects(true);
      window.dispatchEvent(new CustomEvent('projectsUpdated'));
      setShareProject({
        ...shareProject,
        members: shareProject.members.filter(m => m.user.id !== userId)
      });
    } catch (err) {
      toast.error(err.message || 'Failed to remove member');
    }
  };

  const resetForm = () => {
    setShowCreateForm(false);
    setCreateStep(1);
    setLocalWarningPending(false);
    setShowFolderBrowser(false);
    setFormData({ name: '', description: '', type: 'empty', gitUrl: '', localPath: '' });
  };

  const handleOpenProject = async (project) => {
    if (loadingContent || project.status === 'creating') return;
    try {
      setLoadingContent(true);
      const content = await getProjectContent(project.id);
      navigate(`/${content.hashedId}/editor`);
    } catch (err) {
      console.error(err);
      toast.error(err.message || t('common.error'));
    } finally {
      setLoadingContent(false);
    }
  };

  const canView = hasPermission(user, 'projects:view');
  const canCreate = hasPermission(user, 'projects:create');

  // RENDER HELPERS
  if (!canView) {
    return (
      <div style={{ padding: '40px', color: 'var(--text-secondary)' }}>
        {t('projects.noPermission') || 'You do not have permission to view projects.'}
      </div>
    );
  }

  if (loading && projects.length === 0) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
        <div className="spinner"></div>
      </div>
    );
  }

  if (showCreateForm) {
    return (
      <div style={{ padding: '24px 20px', maxWidth: 800, margin: '0 auto', height: '100%', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button 
              className="btn btn-secondary" 
              onClick={() => {
                if (createStep > 1) {
                  setCreateStep(createStep - 1);
                } else {
                  resetForm();
                }
              }}
              style={{ padding: '8px', borderRadius: '50%', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
            >
              <BackIcon />
            </button>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
              {t('projects.newProject')}
            </h2>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <div style={{ width: 24, height: 4, borderRadius: 2, background: createStep >= 1 ? 'var(--accent-primary)' : 'var(--border-primary)', transition: 'background 0.3s ease' }} />
            <div style={{ width: 24, height: 4, borderRadius: 2, background: createStep >= 2 ? 'var(--accent-primary)' : 'var(--border-primary)', transition: 'background 0.3s ease' }} />
          </div>
        </div>
        
        <div style={{ background: 'var(--bg-secondary)', borderRadius: 16, border: '1px solid var(--border-primary)', padding: '24px', boxShadow: 'var(--shadow-md)' }}>
          {createStep === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div>
                <h3 style={{ margin: '0 0 4px 0', fontSize: 16 }}>{t('projects.projectType')}</h3>
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13 }}>{t('projects.typeSubtitle')}</p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
                <TypeCard 
                  title={t('projects.typeEmpty')} 
                  desc={t('projects.typeEmptyDesc')} 
                  icon={<FileIcon />} 
                  checked={formData.type === 'empty'} 
                  onChange={() => setFormData({ ...formData, type: 'empty' })} 
                />
                <TypeCard 
                  title={t('projects.typeGit')} 
                  desc={t('projects.typeGitDesc')} 
                  icon={<GitIcon />} 
                  checked={formData.type === 'git'} 
                  disabled={true} 
                />
                <TypeCard 
                  title={t('projects.typeWide')} 
                  desc={t('projects.typeWideDesc')} 
                  icon={<LayoutIcon />} 
                  checked={formData.type === 'wide'} 
                  disabled={true} 
                />
                <TypeCard 
                  title={t('projects.typeLocal')} 
                  desc={t('projects.typeLocalDesc')} 
                  icon={<LocalFolderIcon />} 
                  checked={formData.type === 'local'} 
                  onChange={() => setFormData({ ...formData, type: 'local' })} 
                />
              </div>
              
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 8, paddingTop: 20, borderTop: '1px solid var(--border-primary)' }}>
                <button type="button" className="btn btn-secondary" onClick={resetForm}>
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    if (formData.type === 'local') {
                      setLocalWarningPending(true);
                    } else {
                      setCreateStep(2);
                    }
                  }}
                >
                  {t('common.next')}
                </button>
              </div>
            </div>
          )}

          {createStep === 2 && (
            <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div>
                <h3 style={{ margin: '0 0 4px 0', fontSize: 16 }}>{t('projects.detailsTitle')}</h3>
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13 }}>{t('projects.detailsSubtitle')}</p>
              </div>

              <div className="form-group" style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 13 }}>{t('projects.projectName')} <span style={{color: 'var(--accent-danger)'}}>*</span></label>
                <input 
                  type="text" 
                  className="form-control" 
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  placeholder={t('projects.projectNamePlaceholder')}
                  required
                  autoFocus
                  style={{ fontSize: 15, padding: '10px 14px' }}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                  <span>README.md</span>
                  <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--text-tertiary)', background: 'var(--bg-primary)', padding: '2px 6px', borderRadius: 4 }}>{t('projects.markdownTag')}</span>
                </label>
                <textarea 
                  className="form-control" 
                  value={formData.description}
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                  placeholder="# My Project..."
                  rows={formData.type === 'local' ? 4 : 6}
                  style={{ 
                    fontFamily: 'monospace', 
                    fontSize: 13, 
                    lineHeight: 1.5, 
                    padding: '12px',
                    background: 'var(--bg-primary)',
                    border: '1px solid var(--border-primary)',
                    resize: 'vertical',
                    minHeight: 120
                  }}
                />
                <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 6 }}>
                  {t('projects.projectDescHint')}
                </div>
              </div>

              {formData.type === 'local' && (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label style={{ fontSize: 13 }}>
                    {t('projects.localPath')} <span style={{color: 'var(--accent-danger)'}}>*</span>
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input 
                      type="text" 
                      className="form-control" 
                      value={formData.localPath}
                      onChange={e => setFormData({ ...formData, localPath: e.target.value })}
                      placeholder={t('projects.localPathPlaceholder')}
                      style={{ flex: 1, fontSize: 14, padding: '10px 14px', fontFamily: 'monospace' }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setShowFolderBrowser(true)}
                      style={{ whiteSpace: 'nowrap', padding: '10px 16px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
                    >
                      <LocalFolderIcon />
                      {t('projects.browseBtn') || 'Browse'}
                    </button>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 6 }}>
                    {t('projects.localPathHint')}
                  </div>
                </div>
              )}

              {showFolderBrowser && (
                <FolderBrowserDialog
                  onSelect={(p) => {
                    setFormData(prev => ({ ...prev, localPath: p }));
                    setShowFolderBrowser(false);
                  }}
                  onClose={() => setShowFolderBrowser(false)}
                />
              )}
              
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 8, paddingTop: 20, borderTop: '1px solid var(--border-primary)' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setCreateStep(1)} disabled={isSubmitting}>
                  {t('common.back')}
                </button>
                <button 
                  type="submit" 
                  className="btn btn-primary" 
                  disabled={!formData.name || isSubmitting || (formData.type === 'local' && !formData.localPath)} 
                  style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                >
                  {isSubmitting ? <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }}></span> : <PlusIcon />} 
                  {isSubmitting ? t('projects.statusCreating') : t('projects.createProject')}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Local Folder Warning Modal — must be inside the showCreateForm block */}
        {localWarningPending && (
          <div style={{
            position: 'fixed',
            top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            backdropFilter: 'blur(6px)',
          }}>
            <div style={{
              background: 'var(--bg-secondary)',
              padding: '32px',
              borderRadius: 20,
              maxWidth: 480,
              width: '90%',
              boxShadow: 'var(--shadow-window)',
              border: '2px solid #f59e0b',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
                <div style={{ color: '#f59e0b', flexShrink: 0 }}><WarningIcon /></div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#f59e0b' }}>
                  {t('projects.localWarningTitle')}
                </h3>
              </div>
              <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 28, fontSize: 14 }}>
                {t('projects.localWarningBody')}
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                <button className="btn btn-secondary" onClick={() => setLocalWarningPending(false)}>
                  {t('common.cancel')}
                </button>
                <button
                  className="btn btn-primary"
                  style={{ background: '#f59e0b', borderColor: '#f59e0b' }}
                  onClick={() => { setLocalWarningPending(false); setCreateStep(2); }}
                >
                  {t('projects.localWarningConfirm')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (shareProject) {
    const availableUsers = companyUsers.filter(u => 
      u.id !== shareProject.createdById && 
      !shareProject.members.some(m => m.user.id === u.id)
    );

    return (
      <div style={{ padding: '32px 40px', maxWidth: 600, margin: '0 auto', height: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 32 }}>
          <button 
            className="btn btn-secondary" 
            onClick={() => setShareProject(null)}
            style={{ padding: '8px', borderRadius: '50%', width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <BackIcon />
          </button>
          <h2 style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>
            {t('projects.accessTitle')}: {shareProject.name}
          </h2>
        </div>

        <div style={{ background: 'var(--bg-secondary)', borderRadius: 16, border: '1px solid var(--border-primary)', padding: 24, boxShadow: 'var(--shadow-md)' }}>
          <div style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
            <select 
              className="form-control" 
              value={selectedUserId} 
              onChange={e => setSelectedUserId(e.target.value)}
              style={{ flex: 1 }}
            >
              <option value="">{t('projects.selectUser')}</option>
              {availableUsers.map(u => (
                <option key={u.id} value={u.id}>{u.displayName} ({u.email})</option>
              ))}
            </select>
            <button 
              className="btn btn-primary" 
              onClick={handleAddMember}
              disabled={!selectedUserId}
            >
              {t('projects.addMember')}
            </button>
          </div>

          <h3 style={{ fontSize: 16, margin: '0 0 16px 0', borderBottom: '1px solid var(--border-primary)', paddingBottom: 12 }}>
            {t('common.users')}
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {shareProject.creator && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', background: 'var(--bg-primary)', borderRadius: 8 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{shareProject.creator.displayName}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>{t('projects.creator')}</div>
                </div>
                <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>{user.id === shareProject.creator.id ? t('projects.you') : ''}</span>
              </div>
            )}
            
            {shareProject.members.length === 0 && (
              <div style={{ color: 'var(--text-tertiary)', fontSize: 14, textAlign: 'center', padding: '16px 0' }}>
                {t('projects.noMembers')}
              </div>
            )}

            {shareProject.members.map(m => (
              <div key={m.user.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', background: 'var(--bg-primary)', borderRadius: 8 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{m.user.displayName}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>{m.user.email}</div>
                </div>
                <button 
                  className="btn btn-secondary" 
                  onClick={() => handleRemoveMember(m.user.id)}
                  style={{ color: 'var(--accent-danger)', fontSize: 12, padding: '4px 12px' }}
                >
                  {t('projects.removeMember')}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '24px', height: '100%', display: 'flex', flexDirection: 'column', position: 'relative' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h2 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: 'var(--text-primary)' }}>{t('projects.title')}</h2>
        {canCreate && (
          <button 
            className="btn btn-primary" 
            style={{ display: 'flex', alignItems: 'center', gap: 8 }}
            onClick={() => setShowCreateForm(true)}
          >
            <PlusIcon /> {t('projects.newProject')}
          </button>
        )}
      </div>


      {projects.length === 0 ? (
        <div style={{ 
          flex: 1, 
          display: 'flex', 
          flexDirection: 'column', 
          alignItems: 'center', 
          justifyContent: 'center',
          color: 'var(--text-tertiary)'
        }}>
          <FolderIcon />
          <p style={{ marginTop: 16, fontSize: 16 }}>{t('projects.noProjects')}</p>
          {canCreate && (
            <button 
              className="btn btn-secondary" 
              style={{ marginTop: 16 }}
              onClick={() => setShowCreateForm(true)}
            >
              {t('projects.createFirst')}
            </button>
          )}
        </div>
      ) : (
        <div style={{ 
          display: 'grid', 
          gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', 
          gap: 16,
          alignContent: 'start',
          flex: 1,
          overflowY: 'auto'
        }}>
          {projects.map(project => (
            <div key={project.id} style={{ 
              background: 'var(--bg-secondary)', 
              borderRadius: 12, 
              padding: 20,
              border: '1px solid var(--border-primary)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <div style={{ 
                  color: 'var(--accent-primary)', 
                  background: 'var(--bg-tertiary)',
                  padding: 10,
                  borderRadius: 10
                }}>
                  <FolderIcon />
                </div>
                <div>
                  <h3 style={{ margin: '0 0 4px 0', fontSize: 16, fontWeight: 600 }}>{project.name}</h3>
                  <div style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                    {project.type === 'git' ? t('projects.typeGit') : project.type === 'wide' ? t('projects.typeWide') : project.type === 'local' ? t('projects.typeLocal') : t('projects.typeEmpty')} • {new Date(project.createdAt).toLocaleDateString()}
                  </div>
                </div>
              </div>
              
              {project.description && (
                <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {project.description}
                </p>
              )}
              
              {project.status === 'creating' && projectLogsMap[project.id] && projectLogsMap[project.id].length > 0 && (
                <div style={{
                  background: '#000',
                  color: '#0f0',
                  fontFamily: 'monospace',
                  fontSize: 11,
                  padding: '8px 12px',
                  borderRadius: 6,
                  maxHeight: 80,
                  overflowY: 'auto',
                  marginTop: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2
                }}>
                  {projectLogsMap[project.id].map((log, i) => (
                    <div key={i} style={{ wordBreak: 'break-all' }}>{log}</div>
                  ))}
                  <div style={{ float: 'left', clear: 'both' }} ref={(el) => { if(el) el.scrollIntoView({ behavior: 'smooth' }) }}></div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--border-primary)' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: project.status === 'error' ? 'var(--accent-danger)' : project.status === 'running' ? '#10b981' : project.status === 'creating' ? 'var(--accent-primary)' : 'var(--text-tertiary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  {project.status === 'creating' && <span className="spinner" style={{ width: 10, height: 10, borderWidth: 2 }}></span>}
                  {project.status === 'error' ? t('projects.statusError') : project.status === 'running' ? t('projects.statusRunning') : project.status === 'creating' ? t('projects.statusCreating') : t('projects.statusCreated')}
                </span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {(user.role === 'admin' || project.createdById === user.id) && (
                    <>
                      <button className="btn btn-secondary" title={t('projects.editBtn') || 'Edit'} style={{ padding: '6px', display: 'flex', alignItems: 'center' }} onClick={() => handleOpenEdit(project)}>
                        <EditIcon />
                      </button>
                      <button className="btn btn-secondary" title={t('projects.deleteBtn')} style={{ padding: '6px', display: 'flex', alignItems: 'center', color: 'var(--accent-danger)' }} onClick={() => setProjectToDelete(project)}>
                        <TrashIcon />
                      </button>
                      <button className="btn btn-secondary" title={t('projects.share')} style={{ padding: '6px', display: 'flex', alignItems: 'center' }} onClick={() => handleOpenShare(project)}>
                        <ShareIcon />
                      </button>
                    </>
                  )}
                  <button className="btn btn-secondary" style={{ padding: '4px 16px', fontSize: 12, height: 30 }} disabled={project.status !== 'running' || loadingContent} onClick={() => handleOpenProject(project)}>
                    {t('projects.openBtn')}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {projectToDelete && (
        <div style={{
          position: 'absolute',
          top: 0, left: 0, right: 0, bottom: 0,
          background: 'var(--bg-overlay)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          backdropFilter: 'blur(4px)',
          borderRadius: 20
        }}>
          <div style={{
            background: 'var(--bg-secondary)',
            padding: 32,
            borderRadius: 16,
            maxWidth: 400,
            width: '100%',
            boxShadow: 'var(--shadow-window)',
            border: '1px solid var(--border-primary)'
          }}>
            <h3 style={{ margin: '0 0 16px 0', fontSize: 20 }}>{t('projects.deleteBtn')} {projectToDelete.name}</h3>
            <p style={{ color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 24 }}>
              {t('projects.deleteConfirm')}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
              <button className="btn btn-secondary" onClick={() => setProjectToDelete(null)}>
                {t('common.cancel')}
              </button>
              <button className="btn btn-primary" style={{ background: 'var(--accent-danger)' }} onClick={confirmDeleteProject}>
                {t('projects.deleteBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Project Modal */}
      {projectToEdit && (
        <div style={{
          position: 'absolute',
          top: 0, left: 0, right: 0, bottom: 0,
          background: 'var(--bg-overlay)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          backdropFilter: 'blur(4px)',
          borderRadius: 20
        }}>
          <div style={{
            background: 'var(--bg-secondary)',
            padding: 32,
            borderRadius: 16,
            maxWidth: 600,
            width: '100%',
            boxShadow: 'var(--shadow-window)',
            border: '1px solid var(--border-primary)'
          }}>
            <h3 style={{ margin: '0 0 16px 0', fontSize: 20 }}>{t('projects.editBtn') || 'Edit Project'}</h3>
            <form onSubmit={handleEditSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="form-group">
                <label>{t('projects.projectName')} <span style={{color: 'var(--accent-danger)'}}>*</span></label>
                <input 
                  type="text" 
                  className="form-control" 
                  value={editFormData.name}
                  onChange={e => setEditFormData({ ...editFormData, name: e.target.value })}
                  placeholder={t('projects.projectNamePlaceholder')}
                  required
                  autoFocus
                />
              </div>
              <div className="form-group">
                <label>README.md</label>
                <textarea 
                  className="form-control" 
                  value={editFormData.description}
                  onChange={e => setEditFormData({ ...editFormData, description: e.target.value })}
                  rows={8}
                  style={{ 
                    fontFamily: 'monospace', 
                    fontSize: 14, 
                    lineHeight: 1.6, 
                    padding: '16px',
                    background: 'var(--bg-primary)',
                    border: '1px solid var(--border-primary)',
                    resize: 'vertical'
                  }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 16 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setProjectToEdit(null)} disabled={isSubmitting}>
                  {t('common.cancel')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={!editFormData.name || isSubmitting}>
                  {isSubmitting ? <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }}></span> : t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Global Loading Overlay */}
      {loadingContent && (
        <div style={{ position: 'absolute', inset: 0, background: 'var(--bg-overlay)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, backdropFilter: 'blur(4px)', borderRadius: 'var(--border-radius-lg)' }}>
          <span className="spinner"></span>
        </div>
      )}
    </div>
  );
}
