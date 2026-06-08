import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useEditorStore } from '../../stores/editorStore';
import { useDialog } from '../Dialog/DialogContext';
import { useWindowManager } from '../WindowManager/WindowManager';
import Logo from '../Logo';
import IdentityWindow from '../IdentityWindow';
import SettingsWindow from '../SettingsWindow';
import ProjectsWindow from '../ProjectsWindow';
import { hasPermission } from '../../utils/permissions';

const ProjectsIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
);

const ManagementIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><polyline points="17 11 19 13 23 9"></polyline></svg>
);

const SettingsIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
);

const LogoutIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
);

const COLLAB_COLORS = ['#0f766e', '#2563eb', '#c2410c', '#9333ea', '#be123c', '#047857', '#7c3aed', '#b45309'];

function colorForCollaborator(collaborator) {
  const source = String(collaborator?.user?.id || collaborator?.user?.email || collaborator?.socketId || 'user');
  let hash = 0;
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash * 31 + source.charCodeAt(i)) >>> 0;
  }
  return COLLAB_COLORS[hash % COLLAB_COLORS.length];
}

function displayNameForCollaborator(collaborator) {
  return collaborator?.user?.displayName || String(collaborator?.user?.email || 'user').split('@')[0] || 'user';
}

export default function EditorHeader({ monacoRef, onOpenFindReplace, editorOptions, onEditorCommand }) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const { prompt } = useDialog();
  const { openWindow } = useWindowManager();
  const navigate = useNavigate();
  const [openMenu, setOpenMenu] = useState(null);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const menuBarRef = useRef(null);
  const userMenuRef = useRef(null);
  const {
    activeFile,
    openFiles,
    saveFile,
    saveAllFiles,
    closeFile,
    toggleTerminal,
    setSidebarPanel,
    sidebarPanel,
    terminalVisible,
    collaborators,
    collaborationStatus,
    collaborationError,
  } = useEditorStore();
  const activeFileCollaborators = collaborators.filter(collaborator => collaborator.activeFile === activeFile);
  const collaborationStatusLabel = {
    connected: t('editor.collaborationLive'),
    connecting: t('editor.collaborationConnecting'),
    error: t('editor.collaborationOffline'),
    disconnected: t('editor.collaborationOffline'),
  }[collaborationStatus] || t('editor.collaborationOffline');

  const menuConfig = [
    {
      label: t('common.file') || 'File',
      items: [
        { label: t('editor.newFile'), shortcut: 'Ctrl+N', action: 'newFile' },
        { label: t('editor.newFolder'), shortcut: '', action: 'newFolder' },
        { type: 'separator' },
        { label: t('editor.save'), shortcut: 'Ctrl+S', action: 'save' },
        { label: t('editor.saveAll'), shortcut: 'Ctrl+Shift+S', action: 'saveAll' },
        { type: 'separator' },
        { label: t('editor.close'), shortcut: 'Alt+W', action: 'close' },
        { label: t('editor.closeOthers'), shortcut: '', action: 'closeOthers' },
        { label: t('editor.closeAll'), shortcut: '', action: 'closeAll' },
      ],
    },
    {
      label: t('common.edit') || 'Edit',
      items: [
        { label: t('editor.undo') || 'Undo', shortcut: 'Ctrl+Z', action: 'undo' },
        { label: t('editor.redo') || 'Redo', shortcut: 'Ctrl+Y', action: 'redo' },
        { type: 'separator' },
        { label: t('common.search'), shortcut: 'Ctrl+F', action: 'find' },
        { label: t('editor.replace') || 'Replace', shortcut: 'Ctrl+H', action: 'replace' },
      ],
    },
    {
      label: t('common.view') || 'View',
      items: [
        { label: t('editor.commandPalette'), shortcut: 'F1', action: 'commandPalette' },
        { type: 'separator' },
        { label: t('editor.explorer'), shortcut: 'Ctrl+B', action: 'toggleSidebar', checked: !!sidebarPanel },
        { label: t('editor.terminal'), shortcut: 'Ctrl+`', action: 'toggleTerminal', checked: terminalVisible },
        { type: 'separator' },
        { label: t('editor.toggleWordWrap'), shortcut: 'Alt+Z', action: 'toggleWordWrap', checked: editorOptions?.wordWrap === 'on' },
        { label: t('editor.toggleMinimap'), shortcut: '', action: 'toggleMinimap', checked: editorOptions?.minimap },
        { label: t('editor.toggleLineNumbers'), shortcut: '', action: 'toggleLineNumbers', checked: editorOptions?.lineNumbers === 'on' },
        { label: t('editor.renderWhitespace'), shortcut: '', action: 'toggleWhitespace', checked: editorOptions?.renderWhitespace === 'all' },
        { type: 'separator' },
        { label: t('editor.zoomIn'), shortcut: 'Ctrl+=', action: 'zoomIn' },
        { label: t('editor.zoomOut'), shortcut: 'Ctrl+-', action: 'zoomOut' },
        { label: t('editor.resetZoom'), shortcut: '', action: 'resetZoom' },
        { type: 'separator' },
        { label: t('editor.formatDocument'), shortcut: 'Shift+Alt+F', action: 'formatDocument' },
        { label: t('editor.goToLine'), shortcut: 'Ctrl+G', action: 'goToLine' },
      ],
    },
  ];

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    
    const handleGlobalNewFile = () => handleAction('newFile');
    window.addEventListener('wide:newFile', handleGlobalNewFile);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('wide:newFile', handleGlobalNewFile);
    };
  }, [activeFile, openFiles, saveFile, saveAllFiles, closeFile, toggleTerminal, setSidebarPanel, sidebarPanel, terminalVisible]);

  const handleOpenWindow = (config) => {
    openWindow(config);
    setIsUserMenuOpen(false);
  };

  const handleAction = async (action) => {
    setOpenMenu(null);
    switch (action) {
      case 'newFile': {
        const name = await prompt(t('editor.fileName'));
        if (name) useEditorStore.getState().createFile(name);
        break;
      }
      case 'newFolder': {
        const name = await prompt(t('editor.folderName'));
        if (name) useEditorStore.getState().createFolder(name);
        break;
      }
      case 'save':
        if (activeFile) saveFile(activeFile);
        break;
      case 'saveAll':
        saveAllFiles();
        break;
      case 'close':
        if (activeFile) closeFile(activeFile);
        break;
      case 'closeOthers':
        if (activeFile) {
          openFiles.forEach(f => {
            if (f.path !== activeFile) closeFile(f.path);
          });
        }
        break;
      case 'closeAll':
        openFiles.forEach(f => closeFile(f.path));
        break;
      case 'undo':
        monacoRef?.current?.trigger('menu', 'undo');
        break;
      case 'redo':
        monacoRef?.current?.trigger('menu', 'redo');
        break;
      case 'find':
        onOpenFindReplace?.('find');
        break;
      case 'replace':
        onOpenFindReplace?.('replace');
        break;
      case 'commandPalette':
      case 'toggleMinimap':
      case 'toggleWordWrap':
      case 'toggleLineNumbers':
      case 'toggleWhitespace':
      case 'zoomIn':
      case 'zoomOut':
      case 'resetZoom':
      case 'formatDocument':
      case 'goToLine':
        onEditorCommand?.(action);
        break;
      case 'toggleTerminal':
        toggleTerminal();
        break;
      case 'toggleSidebar':
        setSidebarPanel(sidebarPanel ? null : 'explorer');
        break;
    }
  };

  const initials = user?.displayName
    ? user.displayName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : '?';

  return (
    <header className="ide-header">
      <div className="ide-header-left">
        <div className="ide-header-logo" onClick={() => navigate('/dashboard')} title={t('common.dashboard')}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 8 }}>
            <polyline points="15 18 9 12 15 6" />
          </svg>
          <Logo size={28} />
          <span className="ide-header-dashboard-label">Панель управления WIDE</span>
        </div>
        <nav className="ide-menu-bar" ref={menuBarRef}>
          {menuConfig.map((menu, mi) => (
            <div key={mi} className="ide-menu-wrapper">
              <button
                className={`ide-menu-trigger ${openMenu === mi ? 'active' : ''}`}
                onClick={() => setOpenMenu(openMenu === mi ? null : mi)}
                onMouseEnter={() => openMenu !== null && setOpenMenu(mi)}
              >
                {menu.label}
              </button>
              {openMenu === mi && (
                <div className="ide-menu-dropdown" ref={dropdown => {
                  if (dropdown) {
                    const rect = dropdown.getBoundingClientRect();
                    if (rect.right > window.innerWidth) {
                      dropdown.style.left = 'auto';
                      dropdown.style.right = '0';
                    }
                  }
                }}>
                  {menu.items.map((item, ii) =>
                    item.type === 'separator' ? (
                      <div key={ii} className="ide-menu-separator" />
                    ) : (
                      <button
                        key={ii}
                        className="ide-menu-item"
                        onClick={() => handleAction(item.action)}
                      >
                        <span className="ide-menu-label">
                          <span className="ide-menu-check">{item.checked ? '*' : ''}</span>
                          <span>{item.label}</span>
                        </span>
                        {item.shortcut && <span className="ide-menu-shortcut">{item.shortcut}</span>}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
          ))}
        </nav>
      </div>
      <div className="ide-header-right">
        <div
          className={`ide-collab-status ${collaborationStatus}`}
          title={collaborationError || collaborationStatusLabel}
        >
          <span />
          {collaborationStatusLabel}
        </div>
        {collaborators.length > 0 && (
          <div
            className="ide-collab-document-users"
            title={t('editor.collaborationOnline', { count: collaborators.length })}
          >
            <span className="ide-collab-document-label">{t('editor.collaborationInDocument')}</span>
            {activeFileCollaborators.length === 0 ? (
              <span className="ide-collab-empty">{t('editor.collaborationNoOne')}</span>
            ) : activeFileCollaborators.slice(0, 4).map(collaborator => (
              <span
                key={collaborator.socketId}
                className="ide-collab-name"
                style={{ '--collab-color': colorForCollaborator(collaborator) }}
                title={displayNameForCollaborator(collaborator)}
              >
                {displayNameForCollaborator(collaborator)}
              </span>
            ))}
            {activeFileCollaborators.length > 4 && (
              <span className="ide-collab-more">+{activeFileCollaborators.length - 4}</span>
            )}
          </div>
        )}
        <div className="header-user-container" ref={userMenuRef}>
          <div 
            className={`ide-user ${isUserMenuOpen ? 'active' : ''}`} 
            onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
          >
            <div className="ide-user-avatar">{initials}</div>
            <span className="ide-user-name">{user?.displayName}</span>
          </div>
          {isUserMenuOpen && (
            <div className="header-user-dropdown ide-user-dropdown">
              <div className="dropdown-user-info">
                <strong>{user?.displayName}</strong>
                <span>{user?.email}</span>
              </div>
              <div className="dropdown-separator" />

              {hasPermission(user, 'projects:view') && (
                <button 
                  className="dropdown-item" 
                  onClick={() => handleOpenWindow({ id: 'projects', titleKey: 'projects.title', icon: <ProjectsIcon />, component: ProjectsWindow, width: 800, height: 600 })}
                >
                  <ProjectsIcon />
                  {t('projects.title')}
                </button>
              )}

              {hasPermission(user, ['users:view', 'groups:view', 'roles:view']) && (
                <button 
                  className="dropdown-item" 
                  onClick={() => handleOpenWindow({ id: 'management', titleKey: 'common.management', icon: <ManagementIcon />, component: IdentityWindow, width: 1000, height: 650 })}
                >
                  <ManagementIcon />
                  {t('common.management')}
                </button>
              )}

              <button 
                className="dropdown-item" 
                onClick={() => handleOpenWindow({ id: 'settings', titleKey: 'common.settings', icon: <SettingsIcon />, component: SettingsWindow, width: 800, height: 600 })}
              >
                <SettingsIcon />
                {t('common.settings')}
              </button>

              <div className="dropdown-separator" />

              <button className="dropdown-item logout-btn" onClick={logout}>
                <LogoutIcon />
                {t('common.logout')}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
