import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import AppLayout from '../components/Layout/AppLayout';
import { useAuth } from '../contexts/AuthContext';
import ProjectPanel from '../components/ProjectPanel';
import { useWindowManager } from '../components/WindowManager/WindowManager';
import ProjectsWindow from '../components/ProjectsWindow';
import { hasPermission } from '../utils/permissions';

const FolderIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
);

export default function DashboardPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { openWindow } = useWindowManager();
  const [isProjectSelected, setIsProjectSelected] = useState(false);

  const handleCreateProject = () => {
    openWindow({
      id: 'projects',
      titleKey: 'projects.title',
      icon: <FolderIcon />,
      component: ProjectsWindow,
      props: { initialCreate: true },
      width: 900,
      height: 700
    });
  };

  return (
    <AppLayout>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
        {!isProjectSelected && (
          <div style={{ maxWidth: 1400, width: '100%', marginBottom: 32 }}>
            <div className="welcome-banner" style={{ marginBottom: 0 }}>
              <h2>
                {t('dashboard.welcome')}, {user?.displayName || t('common.admin')}
              </h2>
              <p>
                {t('dashboard.subtitle')}
              </p>
            </div>
          </div>
        )}

        <div className="dashboard-content" style={{ maxWidth: isProjectSelected ? '100%' : 1400, width: '100%' }}>
          {hasPermission(user, 'projects:view') ? (
            <ProjectPanel 
              onCreateClick={handleCreateProject} 
              onSelect={() => setIsProjectSelected(true)}
              onBack={() => setIsProjectSelected(false)}
            />
          ) : (
            <div style={{ 
              padding: '80px', 
              textAlign: 'center', 
              background: 'var(--bg-secondary)', 
              borderRadius: 'var(--border-radius-lg)', 
              border: '1px solid var(--border-primary)',
              color: 'var(--text-tertiary)',
              marginTop: 24
            }}>
              <FolderIcon />
              <p style={{ marginTop: 16, fontSize: 18 }}>{t('projects.noPermission') || 'You do not have permission to view projects.'}</p>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
