import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useWindowManager } from '../WindowManager/WindowManager';
import Logo from '../Logo';
import IdentityWindow from '../IdentityWindow';
import SettingsWindow from '../SettingsWindow';
import ProjectsWindow from '../ProjectsWindow';
import { hasPermission } from '../../utils/permissions';

const DashboardIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
);

const ProjectsIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
);

const ManagementIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><polyline points="17 11 19 13 23 9"></polyline></svg>
);

const SettingsIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
);

const LogoutIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
);

export default function Header() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const { openWindow } = useWindowManager();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleOpenWindow = (config) => {
    openWindow(config);
    setIsMenuOpen(false);
  };

  const initials = user?.displayName
    ? user.displayName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : '?';

  return (
    <header className="header">
      <div className="header-left">
        <div className="header-logo">
          <Logo size={36} />
          <span>WIDE</span>
        </div>
        {user?.companyName && (
          <span className="header-company">{user.companyName}</span>
        )}
      </div>
      <div className="header-right">
        <div className="header-user-container" ref={menuRef}>
          <div 
            className={`header-user ${isMenuOpen ? 'active' : ''}`} 
            onClick={() => setIsMenuOpen(!isMenuOpen)}
          >
            <div className="header-user-avatar">{initials}</div>
            <span className="header-user-name">{user?.displayName}</span>
          </div>
          {isMenuOpen && (
            <div className="header-user-dropdown">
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
