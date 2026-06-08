import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import 'github-markdown-css/github-markdown.css';
import { getProjects, getProjectContent } from '../services/api';
import { hasPermission } from '../utils/permissions';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './Toast/ToastContext';

// Icons
const FolderIcon = ({ size = 20, color = 'currentColor' }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
);

const FileIcon = ({ size = 16, color = 'currentColor' }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><polyline points="13 2 13 9 20 9"></polyline></svg>
);

const PlusIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
);

const BackIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5"></path><polyline points="12 19 5 12 12 5"></polyline></svg>
);

const BookIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>
);

const ExternalLinkIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
);

const ListIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
);

const ChevronRightIcon = ({ size = 12, expanded = false }) => (
  <svg 
    xmlns="http://www.w3.org/2000/svg" 
    width={size} height={size} 
    viewBox="0 0 24 24" fill="none" stroke="currentColor" 
    strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
    style={{ transform: expanded ? 'rotate(90deg)' : 'none', transition: 'transform 0.2s ease' }}
  >
    <polyline points="9 18 15 12 9 6"></polyline>
  </svg>
);

const buildTree = (files) => {
  const root = [];
  const map = {};

  files.forEach(path => {
    const parts = path.split('/');
    let currentLevel = root;
    let currentPath = '';

    parts.forEach((part, index) => {
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isLast = index === parts.length - 1;

      if (!map[currentPath]) {
        const newNode = {
          name: part,
          path: currentPath,
          type: isLast ? 'file' : 'directory',
          children: []
        };
        map[currentPath] = newNode;
        currentLevel.push(newNode);
      } else if (!isLast) {
        map[currentPath].type = 'directory';
      }
      currentLevel = map[currentPath].children;
    });
  });

  const sortNodes = (nodes) => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
    nodes.forEach(node => {
      if (node.children.length > 0) sortNodes(node.children);
    });
  };

  sortNodes(root);
  return root;
};

function isExternalImageSrc(src) {
  return /^(https?:|data:|blob:)/i.test(String(src || ''));
}

function normalizeReadmeAssetPath(src) {
  if (!src || isExternalImageSrc(src)) return null;
  const clean = String(src).split('#')[0].split('?')[0].replace(/^\/+/, '');
  if (!clean || clean.startsWith('..') || clean.includes('/../')) return null;
  return clean;
}

function ProjectMarkdownImage({ projectId, src, alt = '', node, ...props }) {
  const [objectUrl, setObjectUrl] = useState('');
  const assetPath = normalizeReadmeAssetPath(src);

  useEffect(() => {
    if (!assetPath || !projectId) {
      setObjectUrl('');
      return undefined;
    }

    let cancelled = false;
    let nextObjectUrl = '';
    const token = localStorage.getItem('wide_token');

    fetch(`/api/projects/${projectId}/assets?path=${encodeURIComponent(assetPath)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => {
        if (!res.ok) throw new Error(`Image request failed with status ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        nextObjectUrl = URL.createObjectURL(blob);
        setObjectUrl(nextObjectUrl);
      })
      .catch(() => {
        if (!cancelled) setObjectUrl('');
      });

    return () => {
      cancelled = true;
      if (nextObjectUrl) URL.revokeObjectURL(nextObjectUrl);
    };
  }, [assetPath, projectId]);

  if (isExternalImageSrc(src)) {
    return <img src={src} alt={alt} loading="lazy" {...props} />;
  }

  if (!assetPath) {
    return alt ? <span>{alt}</span> : null;
  }

  if (!objectUrl) {
    return alt ? <span>{alt}</span> : null;
  }

  return <img src={objectUrl} alt={alt} loading="lazy" {...props} />;
}

export default function ProjectPanel({ onCreateClick, onSelect, onBack }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedProject, setSelectedProject] = useState(null);
  const [projectContent, setProjectContent] = useState(null);
  const [loadingContent, setLoadingContent] = useState(false);
  const [expandedFolders, setExpandedFolders] = useState({});

  const fetchProjects = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await getProjects();
      setProjects(res.projects || []);
    } catch (err) {
      console.error('Fetch projects error:', err);
      if (!silent) toast.error(t('projects.fetchError'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [t, toast]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  useEffect(() => {
    const refreshSilently = () => fetchProjects(true);
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') refreshSilently();
    };

    window.addEventListener('focus', refreshSilently);
    window.addEventListener('projectsUpdated', refreshSilently);
    document.addEventListener('visibilitychange', refreshIfVisible);

    return () => {
      window.removeEventListener('focus', refreshSilently);
      window.removeEventListener('projectsUpdated', refreshSilently);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [fetchProjects]);

  // Polling for project status
  useEffect(() => {
    const hasCreating = projects.some(p => p.status === 'creating');
    if (hasCreating) {
      const interval = setInterval(() => fetchProjects(true), 3000);
      return () => clearInterval(interval);
    }
  }, [projects, fetchProjects]);

  const handleDetails = async (project) => {
    if (loadingContent) return;
    
    console.log(`Opening details for project: ${project.id}`);
    try {
      setLoadingContent(true);
      const content = await getProjectContent(project.id);
      console.log('Received project content:', content);
      setProjectContent(content);
      setSelectedProject(project);
      setExpandedFolders({}); // Reset expanded folders
      if (onSelect) onSelect(project);
    } catch (err) {
      console.error('Get details error:', err);
      // Fallback content if backend fails (e.g. project still creating)
      setProjectContent({ 
        readme: project.description || `# ${project.name}`, 
        files: [], 
        hashedId: '' 
      });
      setSelectedProject(project);
      setExpandedFolders({}); // Reset expanded folders
      if (onSelect) onSelect(project);
    } finally {
      setLoadingContent(false);
    }
  };

  const handleBack = () => {
    setSelectedProject(null);
    setProjectContent(null);
    setExpandedFolders({});
    if (onBack) onBack();
  };

  const toggleFolder = (path) => {
    setExpandedFolders(prev => ({
      ...prev,
      [path]: !prev[path]
    }));
  };

  const renderFileTree = (nodes, depth = 0) => {
    return nodes.map((node) => {
      const isDir = node.type === 'directory';
      const isExpanded = expandedFolders[node.path];
      
      return (
        <div key={node.path}>
          <div 
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              padding: '12px 24px', 
              paddingLeft: 24 + depth * 20,
              borderBottom: '1px solid var(--border-secondary)',
              fontSize: 14,
              transition: 'background 0.2s ease',
              cursor: isDir ? 'pointer' : 'default',
              background: isDir ? 'var(--bg-tertiary)' : 'transparent'
            }} 
            className="project-file-row"
            onClick={() => isDir && toggleFolder(node.path)}
          >
            <div style={{ width: 24, display: 'flex', alignItems: 'center', color: 'var(--text-tertiary)' }}>
              {isDir && <ChevronRightIcon expanded={isExpanded} />}
            </div>
            <div style={{ width: 28, display: 'flex', alignItems: 'center', color: isDir ? 'var(--accent-primary)' : 'var(--text-tertiary)' }}>
              {isDir ? <FolderIcon size={18} /> : <FileIcon size={18} />}
            </div>
            <span style={{ 
              flex: 1, 
              color: isDir ? 'var(--text-primary)' : 'var(--text-link)', 
              fontWeight: isDir ? 600 : 500,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}>
              {node.name}
            </span>
          </div>
          {isDir && isExpanded && node.children.length > 0 && renderFileTree(node.children, depth + 1)}
          {isDir && isExpanded && node.children.length === 0 && (
            <div style={{ padding: '10px 24px', paddingLeft: 24 + (depth + 1) * 20 + 52, fontSize: 13, color: 'var(--text-tertiary)', fontStyle: 'italic', borderBottom: '1px solid var(--border-secondary)' }}>
              {t('projects.folderBrowserEmpty')}
            </div>
          )}
        </div>
      );
    });
  };

  const handleOpen = (hashedId) => {
    if (!hashedId) return;
    navigate(`/${hashedId}/editor`);
  };

  const fileTree = useMemo(() => {
    if (!projectContent?.files) return [];
    return buildTree(projectContent.files);
  }, [projectContent?.files]);

  const canCreate = hasPermission(user, 'projects:create');

  if (loading && !selectedProject) {
    return (
      <div style={{ padding: '80px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-secondary)', borderRadius: 'var(--border-radius-lg)', border: '1px solid var(--border-primary)' }}>
        <span className="spinner"></span>
      </div>
    );
  }

  // GITHUB STYLE DETAILS VIEW
  if (selectedProject && projectContent) {
    const projectOwnerName = selectedProject.creator?.displayName || user.displayName;

    return (
      <div className="project-panel github-style" style={{ position: 'relative', display: 'flex', flexDirection: 'column', border: '1px solid var(--border-primary)', borderRadius: 'var(--border-radius-lg)', background: 'var(--bg-secondary)', overflow: 'hidden', boxShadow: 'var(--shadow-md)' }}>
        {/* Header / Breadcrumbs */}
        <div style={{ padding: '20px 40px', borderBottom: '1px solid var(--border-secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-secondary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <button 
              type="button" 
              className="btn btn-secondary btn-sm" 
              onClick={handleBack} 
              style={{ padding: '8px 14px', minWidth: 'auto', background: 'var(--bg-tertiary)', borderRadius: 8 }}
            >
              <BackIcon />
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 20, fontWeight: 600 }}>
              <FolderIcon size={22} color="var(--accent-primary)" />
              <span style={{ color: 'var(--text-tertiary)', fontWeight: 400 }}>{projectOwnerName}</span>
              <span style={{ color: 'var(--text-tertiary)', fontWeight: 300 }}>/</span>
              <span style={{ color: 'var(--text-primary)' }}>{selectedProject.name}</span>
            </div>
          </div>
          <button 
            type="button" 
            className="btn btn-primary" 
            onClick={() => handleOpen(projectContent.hashedId)} 
            disabled={!projectContent.hashedId || selectedProject.status !== 'running'}
            style={{ height: 40, padding: '0 20px', fontSize: 14, borderRadius: 10 }}
          >
            <ExternalLinkIcon /> {t('projects.open')}
          </button>
        </div>
        
        {/* Main Content Area */}
        <div style={{ padding: '32px 40px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
             <div style={{ display: 'flex', gap: 8 }}>
                {/* Branch selector removed as it was fake */}
             </div>
             <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                <strong>{projectContent.files.length}</strong> {t('projects.files')}
             </div>
          </div>

          <div style={{ border: '1px solid var(--border-primary)', borderRadius: 12, overflow: 'hidden', marginBottom: 32, boxShadow: 'var(--shadow-sm)' }}>
            <div style={{ padding: '16px 24px', background: 'var(--bg-tertiary)', borderBottom: '1px solid var(--border-primary)', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                 <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--accent-primary)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>
                    {projectOwnerName.charAt(0).toUpperCase()}
                 </div>
                 <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{projectOwnerName}</span>
              </div>
              <div style={{ color: 'var(--text-tertiary)', fontSize: 13 }}>
                {new Date(selectedProject.createdAt).toLocaleDateString()}
              </div>
            </div>

            <div style={{ background: 'var(--bg-secondary)' }}>
              {projectContent.files.length === 0 ? (
                <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 15 }}>
                  {selectedProject.status === 'creating' ? t('projects.waitingForFiles') : t('projects.noFiles')}
                </div>
              ) : (
                renderFileTree(fileTree)
              )}
            </div>
          </div>

          <div style={{ border: '1px solid var(--border-primary)', borderRadius: 12, background: 'var(--bg-secondary)', boxShadow: 'var(--shadow-sm)' }}>
            <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border-primary)', display: 'flex', alignItems: 'center', gap: 12, fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', background: 'var(--bg-tertiary)' }}>
              <ListIcon />
              <span>{t('projects.readme')}</span>
            </div>
            <div style={{ padding: '48px 64px', fontSize: 16, lineHeight: 1.8, color: 'var(--text-primary)', fontFamily: 'var(--font-main)' }}>
              <div className="markdown-body project-readme-body" style={{ background: 'transparent', color: 'inherit', fontFamily: 'inherit' }}>
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    img: (props) => <ProjectMarkdownImage projectId={selectedProject.id} {...props} />,
                  }}
                >
                  {projectContent.readme}
                </ReactMarkdown>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // GRID VIEW
  return (
    <div className="project-panel-container" style={{ position: 'relative' }}>
      <div className="project-panel" style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--border-primary)', borderRadius: 'var(--border-radius-lg)', background: 'var(--bg-secondary)', overflow: 'hidden', boxShadow: 'var(--shadow-md)' }}>
        <div style={{ padding: '24px 32px', borderBottom: '1px solid var(--border-secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-secondary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
             <FolderIcon size={28} color="var(--accent-primary)" />
             <h3 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: 'var(--text-primary)' }}>{t('projects.dashboardPanelTitle')}</h3>
          </div>
          {canCreate && (
            <button 
              type="button" 
              className="btn btn-primary" 
              onClick={onCreateClick} 
              style={{ height: 44, padding: '0 24px', borderRadius: 'var(--border-radius)', fontSize: 15 }}
            >
              <PlusIcon /> {t('common.create')}
            </button>
          )}
        </div>

        <div style={{ padding: 32, background: 'var(--bg-primary)' }}>
          {projects.length === 0 ? (
            <div style={{ padding: '100px 0', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-tertiary)', gap: 16 }}>
              <FolderIcon size={64} />
              <p style={{ margin: 0, fontSize: 18, fontWeight: 500 }}>{t('projects.noProjects')}</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 32 }}>
              {projects.map(project => (
                <div key={project.id} style={{ 
                  background: 'var(--bg-secondary)', 
                  padding: 32, 
                  borderRadius: 'var(--border-radius-lg)', 
                  border: '1px solid var(--border-secondary)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 20,
                  boxShadow: 'var(--shadow-sm)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 20 }}>
                    <div style={{ color: 'var(--accent-primary)', background: 'var(--bg-tertiary)', padding: 14, borderRadius: 14 }}>
                      <FolderIcon size={28} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h4 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{project.name}</h4>
                      <div style={{ fontSize: 14, color: 'var(--text-tertiary)', fontWeight: 500, marginTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                        {project.status === 'running' && <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#10b981' }}></span>}
                        {project.status === 'creating' && <span className="spinner" style={{ width: 12, height: 12, borderWidth: 2 }}></span>}
                        {new Date(project.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                  
                  <p style={{ margin: 0, fontSize: 15, color: 'var(--text-secondary)', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '4.5em', lineHeight: 1.6 }}>
                    {project.description || t('projects.noDescription')}
                  </p>

                  <div style={{ display: 'flex', gap: 16, marginTop: 'auto', paddingTop: 24, borderTop: '1px solid var(--border-secondary)' }}>
                    <button 
                      type="button"
                      className="btn btn-secondary" 
                      style={{ flex: 1, fontSize: 15, height: 46, cursor: 'pointer', background: 'var(--bg-tertiary)', borderRadius: 10 }} 
                      onClick={() => handleDetails(project)}
                      disabled={loadingContent}
                    >
                      {t('projects.details')}
                    </button>
                    <button 
                      type="button"
                      className="btn btn-primary" 
                      style={{ flex: 1, fontSize: 15, height: 46, cursor: 'pointer', borderRadius: 10 }} 
                      disabled={project.status !== 'running' || loadingContent}
                      onClick={() => {
                        setLoadingContent(true);
                        getProjectContent(project.id)
                          .then(c => handleOpen(c.hashedId))
                          .catch(() => toast.error(t('common.error')))
                          .finally(() => setLoadingContent(false));
                      }}
                    >
                      {project.status === 'creating' ? t('projects.statusCreating') : t('projects.open')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {loadingContent && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(255, 255, 255, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, backdropFilter: 'blur(4px)', borderRadius: 'var(--border-radius-lg)' }}>
          <span className="spinner"></span>
        </div>
      )}
    </div>
  );
}
