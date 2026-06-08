import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import UsersTab from './UsersTab';
import GroupsTab from './GroupsTab';
import RolesTab from './RolesTab';

const UsersIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
);

const GroupsIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
);

const RolesIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
);

export default function IdentityWindow({ initialTab = 'users' }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState(initialTab);

  const hasPermission = (perm) => {
    if (!user || !user.permissions) return false;
    if (user.permissions.includes('*')) return true;
    return user.permissions.includes(perm);
  };

  const tabs = [
    { id: 'users', icon: <UsersIcon />, label: t('common.users'), permission: 'users:view' },
    { id: 'groups', icon: <GroupsIcon />, label: t('common.groups'), permission: 'groups:view' },
    { id: 'roles', icon: <RolesIcon />, label: t('common.roles'), permission: 'roles:view' },
  ].filter(tab => hasPermission(tab.permission));

  useEffect(() => {
    if (tabs.length > 0 && !tabs.find(t => t.id === activeTab)) {
      setActiveTab(tabs[0].id);
    }
  }, [tabs, activeTab]);

  if (tabs.length === 0) {
    return <div style={{ padding: 20 }}>{t('common.no_permission')}</div>;
  }

  return (
    <div className="settings-container" style={{ height: '100%', background: 'var(--bg-secondary)' }}>
      <div className="settings-sidebar" style={{ width: 180, padding: '16px 8px', background: 'var(--bg-secondary)' }}>
        <div style={{ padding: '0 12px 16px', fontSize: 10, fontWeight: 700, color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          {t('common.management')}
        </div>
        {tabs.map(tab => (
          <div 
            key={tab.id}
            className={`settings-nav-item ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              marginBottom: 2,
              fontSize: 13,
              fontWeight: 600,
              gap: 10
            }}
          >
            <span style={{ color: activeTab === tab.id ? '#fff' : 'var(--accent-primary)', display: 'flex' }}>{tab.icon}</span>
            {tab.label}
          </div>
        ))}
      </div>
      <div className="settings-content" style={{ padding: 0, flex: 1, borderLeft: '1px solid var(--border-primary)' }}>
        {activeTab === 'users' && <UsersTab />}
        {activeTab === 'groups' && <GroupsTab />}
        {activeTab === 'roles' && <RolesTab />}
      </div>
    </div>
  );
}
