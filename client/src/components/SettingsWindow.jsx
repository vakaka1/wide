import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './Toast/ToastContext';
import { getSettings, updateSettings, changePassword } from '../services/api';

const AppearanceIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path></svg>
);

const LanguageIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
);

const AccountIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
);

const SecurityIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
);

export default function SettingsWindow() {
  const { t, i18n } = useTranslation();
  const { currentTheme, setTheme, themes } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('appearance');
  const [settings, setSettings] = useState({ auth_token_lifetime: '24h', password_min_length: '8' });
  const [isCustomLifetime, setIsCustomLifetime] = useState(false);
  const [customLifetime, setCustomLifetime] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Change password state
  const [pwdCurrent, setPwdCurrent] = useState('');
  const [pwdNew, setPwdNew] = useState('');
  const [pwdConfirm, setPwdConfirm] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);

  const hasPermission = (perm) => {
    if (!user || !user.permissions) return false;
    if (user.permissions.includes('*')) return true;
    return user.permissions.includes(perm);
  };

  const canManageSettings = hasPermission('manage_settings');

  const tabs = [
    { id: 'appearance', icon: <AppearanceIcon />, label: t('settings.appearance') || 'Appearance' },
    { id: 'language', icon: <LanguageIcon />, label: t('settings.language') || 'Language' },
    { id: 'account', icon: <AccountIcon />, label: t('settings.account') || 'Account' },
    ...(canManageSettings ? [{ id: 'security', icon: <SecurityIcon />, label: t('settings.security') || 'Security' }] : []),
  ];

  useEffect(() => {
    if (activeTab === 'security' && canManageSettings) {
      loadSettings();
    }
  }, [activeTab, canManageSettings]);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const data = await getSettings();
      setSettings(data);

      const presets = ['36500d', '24h', '7d'];
      if (!presets.includes(data.auth_token_lifetime)) {
        setIsCustomLifetime(true);
        setCustomLifetime(data.auth_token_lifetime);
      }
    } catch (err) {
      console.error('Failed to load settings', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSecurity = async () => {
    setSaving(true);
    try {
      const finalSettings = { ...settings };
      if (isCustomLifetime) {
        finalSettings.auth_token_lifetime = customLifetime;
      }
      await updateSettings(finalSettings);
      toast.success(t('settings.saveSuccess') || 'Settings saved successfully');
    } catch (err) {
      console.error('Failed to save settings', err);
      toast.error(err.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwdNew !== pwdConfirm) {
      return toast.error(t('settings.passwordsDoNotMatch'));
    }
    setPwdSaving(true);
    try {
      await changePassword({ currentPassword: pwdCurrent, newPassword: pwdNew });
      toast.success(t('settings.passwordChangeSuccess'));
      setPwdCurrent('');
      setPwdNew('');
      setPwdConfirm('');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPwdSaving(false);
    }
  };

  const renderContent = () => {
    switch (activeTab) {
      case 'appearance':
        return (
          <div className="settings-section">
            <h2 className="settings-section-title">{t('settings.appearance') || 'Appearance'}</h2>
            <p className="settings-section-desc">{t('settings.appearanceDesc') || 'Customize how WIDE looks for you.'}</p>
            
            <div className="theme-grid">
              {themes.map(theme => (
                <button 
                  key={theme.id}
                  className={`theme-chip ${currentTheme === theme.id ? 'active' : ''}`}
                  onClick={() => setTheme(theme.id)}
                >
                  <div className={`theme-preview preview-${theme.id}`}>
                    <div className="theme-preview-header"></div>
                    <div className="theme-preview-body">
                      <div className="theme-preview-sidebar"></div>
                      <div className="theme-preview-content">
                        <div className="theme-preview-card">
                          <div className="theme-preview-bar"></div>
                          <div className="theme-preview-bar short"></div>
                        </div>
                        <div className="theme-preview-card">
                          <div className="theme-preview-bar"></div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <span className="theme-name">{t(`init.themes.${theme.id}`)}</span>
                </button>
              ))}
            </div>
          </div>
        );
      case 'language':
        return (
          <div className="settings-section">
            <h2 className="settings-section-title">{t('settings.language') || 'Language'}</h2>
            <p className="settings-section-desc">{t('settings.languageDesc') || 'Choose your preferred language for the interface.'}</p>
            
            <div className="settings-card">
              <div className="settings-row">
                <div className="settings-info">
                  <span className="settings-label">{t('settings.selectLanguage') || 'Interface Language'}</span>
                </div>
                <div className="settings-control">
                  <select 
                    value={i18n.language} 
                    className="settings-input"
                    onChange={(e) => {
                      const newLang = e.target.value;
                      i18n.changeLanguage(newLang);
                      localStorage.setItem('lang', newLang);
                    }}
                  >
                    <option value="en">🇺🇸 English</option>
                    <option value="ru">🇷🇺 Русский</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        );
      case 'account':
        return (
          <div className="settings-section">
            <h2 className="settings-section-title">{t('settings.account') || 'Account'}</h2>
            <p className="settings-section-desc">{t('settings.accountDesc') || 'Manage your personal profile information.'}</p>
            
            <div className="settings-card">
              <div className="settings-row">
                <div className="settings-info">
                  <span className="settings-label">{t('settings.displayName') || 'Display Name'}</span>
                </div>
                <div className="settings-control">
                  <input defaultValue={user?.displayName} className="settings-input" />
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-info">
                  <span className="settings-label">{t('common.email') || 'Email'}</span>
                </div>
                <div className="settings-control">
                  <input defaultValue={user?.email} disabled className="settings-input" style={{ opacity: 0.7 }} />
                </div>
              </div>
            </div>

            <h2 className="settings-section-title" style={{ marginTop: 32 }}>{t('settings.changePassword')}</h2>
            <div className="settings-card">
              <form onSubmit={handleChangePassword}>
                <div className="settings-row">
                  <div className="settings-info">
                    <span className="settings-label">{t('settings.currentPassword')}</span>
                  </div>
                  <div className="settings-control">
                    <input 
                      type="password" 
                      value={pwdCurrent} 
                      onChange={e => setPwdCurrent(e.target.value)} 
                      className="settings-input" 
                      required 
                    />
                  </div>
                </div>
                <div className="settings-row">
                  <div className="settings-info">
                    <span className="settings-label">{t('settings.newPassword')}</span>
                  </div>
                  <div className="settings-control">
                    <input 
                      type="password" 
                      value={pwdNew} 
                      onChange={e => setPwdNew(e.target.value)} 
                      className="settings-input" 
                      required 
                    />
                  </div>
                </div>
                <div className="settings-row">
                  <div className="settings-info">
                    <span className="settings-label">{t('settings.confirmPassword')}</span>
                  </div>
                  <div className="settings-control">
                    <input 
                      type="password" 
                      value={pwdConfirm} 
                      onChange={e => setPwdConfirm(e.target.value)} 
                      className="settings-input" 
                      required 
                    />
                  </div>
                </div>
                <div className="settings-row">
                  <button 
                    type="submit" 
                    className="btn btn-primary" 
                    disabled={pwdSaving}
                  >
                    {pwdSaving ? t('settings.saving') : t('settings.changePassword')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      case 'security':
        return (
          <div className="settings-section">
            <h2 className="settings-section-title">{t('settings.security')}</h2>
            <p className="settings-section-desc">{t('settings.securityDesc')}</p>
            
            {loading ? (
              <div className="loading-placeholder">{t('settings.loading')}</div>
            ) : (
              <div className="settings-card">
                <div className="settings-row">
                  <div className="settings-info">
                    <span className="settings-label">{t('settings.authTokenLifetime')}</span>
                    <span className="settings-hint">{t('settings.authTokenLifetimeHint')}</span>
                  </div>
                  <div className="settings-control">
                    <select 
                      value={isCustomLifetime ? 'custom' : settings.auth_token_lifetime} 
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === 'custom') {
                          setIsCustomLifetime(true);
                          setCustomLifetime(settings.auth_token_lifetime === 'custom' ? '' : settings.auth_token_lifetime);
                        } else {
                          setIsCustomLifetime(false);
                          setSettings({ ...settings, auth_token_lifetime: val });
                        }
                      }}
                      className="settings-input"
                    >
                      <option value="36500d">{t('settings.lifetimes.always')}</option>
                      <option value="24h">{t('settings.lifetimes.day')}</option>
                      <option value="7d">{t('settings.lifetimes.week')}</option>
                      <option value="custom">{t('settings.lifetimes.custom')}</option>
                    </select>
                    
                    {isCustomLifetime && (
                      <input 
                        value={customLifetime}
                        onChange={(e) => setCustomLifetime(e.target.value)}
                        className="settings-input"
                        placeholder={t('settings.customLifetimePlaceholder')}
                        style={{ marginTop: 8 }}
                      />
                    )}
                  </div>
                </div>

                <div className="settings-row">
                  <div className="settings-info">
                    <span className="settings-label">{t('settings.passwordMinLength')}</span>
                    <span className="settings-hint">{t('settings.passwordMinLengthHint')}</span>
                  </div>
                  <div className="settings-control">
                    <input 
                      type="number"
                      value={settings.password_min_length} 
                      onChange={(e) => setSettings({ ...settings, password_min_length: e.target.value })}
                      className="settings-input" 
                      placeholder="8"
                      min="1"
                    />
                  </div>
                </div>

                <div className="settings-row" style={{ borderTop: '1px solid var(--border-primary)', paddingTop: 20, marginTop: 10 }}>
                  <button 
                    className="btn btn-primary" 
                    onClick={handleSaveSecurity}
                    disabled={saving}
                  >
                    {saving ? t('settings.saving') : t('settings.saveSettings')}
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div className="settings-container">
      <div className="settings-sidebar">
        {tabs.map(tab => (
          <div 
            key={tab.id}
            className={`settings-nav-item ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.icon}
            {tab.label}
          </div>
        ))}
      </div>
      <div className="settings-content">
        {renderContent()}
      </div>
    </div>
  );
}
