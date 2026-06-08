import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { initCompany } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast/ToastContext';
import { useTheme } from '../contexts/ThemeContext';
import Logo from '../components/Logo';

export default function InitPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { login: authLogin } = useAuth();
  const toast = useToast();
  const { currentTheme, setTheme, themes } = useTheme();

  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    companyName: '',
    adminName: '',
    adminEmail: '',
    adminPassword: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const nextStep = () => setStep(s => s + 1);
  const prevStep = () => setStep(s => s - 1);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = await initCompany(form);
      toast.success(t('init.success'));
      if (data.token) {
        authLogin(data.user, data.token);
        navigate('/dashboard');
      } else {
        navigate('/login');
      }
    } catch (err) {
      setError(err.message);
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const renderStep = () => {
    switch (step) {
      case 1:
        return (
          <div className="wizard-step">
            <div className="auth-brand">
              <Logo size={80} className="auth-logo-margin" />
              <h1>{t('init.welcomeTitle') || 'Welcome to WIDE'}</h1>
              <p>{t('init.welcomeSubtitle') || 'Let\'s set up your workspace. First, choose your language and theme.'}</p>
            </div>
            
            <div className="form-group">
              <label>{t('init.selectLanguage')}</label>
              <select
                className="lang-switch-large"
                value={i18n.language}
                onChange={(e) => i18n.changeLanguage(e.target.value)}
                style={{ height: '56px', fontSize: '16px' }}
              >
                <option value="en">🇺🇸 English</option>
                <option value="ru">🇷🇺 Русский</option>
              </select>
            </div>

            <div className="form-group">
              <label>{t('init.selectTheme')}</label>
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

            <button className="auth-submit" onClick={nextStep}>
              {t('common.continue') || 'Continue'}
            </button>
          </div>
        );

      case 2:
        return (
          <div className="wizard-step">
            <div className="auth-brand">
              <Logo size={80} className="auth-logo-margin" />
              <h1>{t('init.companyTitle') || 'Your Company'}</h1>
              <p>{t('init.companySubtitle') || 'Tell us a bit about your organization.'}</p>
            </div>

            <div className="form-group">
              <label>{t('init.companyName')}</label>
              <input
                name="companyName"
                autoFocus
                value={form.companyName}
                onChange={handleChange}
                placeholder={t('init.companyNamePlaceholder')}
                required
              />
            </div>

            <div style={{ display: 'flex', gap: 12 }}>
              <button className="btn btn-secondary" style={{ flex: 1, height: '56px' }} onClick={prevStep}>
                {t('common.back') || 'Back'}
              </button>
              <button 
                className="auth-submit" 
                style={{ flex: 2, marginTop: 0 }} 
                onClick={nextStep}
                disabled={!form.companyName}
              >
                {t('common.next') || 'Next Step'}
              </button>
            </div>
          </div>
        );

      case 3:
        return (
          <div className="wizard-step">
            <div className="auth-brand">
              <Logo size={80} className="auth-logo-margin" />
              <h1>{t('init.adminTitle') || 'Administrator'}</h1>
              <p>{t('init.adminSubtitle') || 'Create the primary administrator account.'}</p>
            </div>

            <form className="auth-form" onSubmit={handleSubmit}>
              <div className="form-group">
                <label>{t('init.adminName')}</label>
                <input
                  name="adminName"
                  autoFocus
                  value={form.adminName}
                  onChange={handleChange}
                  placeholder={t('init.adminNamePlaceholder')}
                  required
                />
              </div>
              <div className="form-group">
                <label>{t('init.adminEmail')}</label>
                <input
                  name="adminEmail"
                  type="email"
                  value={form.adminEmail}
                  onChange={handleChange}
                  placeholder={t('init.adminEmailPlaceholder')}
                  required
                />
              </div>
              <div className="form-group">
                <label>{t('init.adminPassword')}</label>
                <input
                  name="adminPassword"
                  type="password"
                  value={form.adminPassword}
                  onChange={handleChange}
                  placeholder={t('init.adminPasswordPlaceholder')}
                  required
                  minLength={6}
                />
              </div>

              <div className="wizard-actions">
                <button type="button" className="btn btn-secondary" onClick={prevStep}>
                  {t('common.back') || 'Back'}
                </button>
                <button className="auth-submit" type="submit" disabled={loading || !form.adminName || !form.adminEmail || form.adminPassword.length < 6}>
                  {loading ? (
                    <>
                      <span className="spinner" /> {t('init.initializing')}
                    </>
                  ) : (
                    t('init.submit')
                  )}
                </button>
              </div>
            </form>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="wizard-progress">
          {[1, 2, 3].map(s => (
            <div key={s} className={`progress-dot ${step >= s ? 'active' : ''}`} />
          ))}
        </div>

        {error && <div className="auth-error">{error}</div>}
        
        {renderStep()}
      </div>
    </div>
  );
}
