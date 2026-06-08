import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { login as apiLogin } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast/ToastContext';
import { useTheme } from '../contexts/ThemeContext';
import Logo from '../components/Logo';

export default function LoginPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { login: authLogin } = useAuth();
  const toast = useToast();
  const { currentTheme, setTheme, themes } = useTheme();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = await apiLogin({ email, password });
      authLogin(data.user, data.token);
      toast.success(t('common.success'));
      navigate('/dashboard');
    } catch (err) {
      const msg = err.message.includes('Invalid') || err.message.includes('invalid')
        ? t('login.invalidCredentials')
        : t('login.loginError');
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <Logo size={80} className="auth-logo-margin" />
          <h1>{t('login.title')}</h1>
          <p>{t('login.subtitle')}</p>
        </div>

        {error && <div className="auth-error">{error}</div>}

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label>{t('login.email')}</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('login.emailPlaceholder')}
              required
            />
          </div>
          <div className="form-group">
            <label>{t('login.password')}</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('login.passwordPlaceholder')}
              required
            />
          </div>
          <button className="auth-submit" type="submit" disabled={loading}>
            {loading ? (
              <>
                <span className="spinner" /> {t('login.loggingIn')}
              </>
            ) : (
              t('login.submit')
            )}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 24, display: 'flex', justifyContent: 'center', gap: 12 }}>
          <select
            className="lang-switch"
            value={currentTheme}
            onChange={(e) => setTheme(e.target.value)}
          >
            {themes.map(theme => (
              <option key={theme.id} value={theme.id}>{t(`init.themes.${theme.id}`)}</option>
            ))}
          </select>
          <select
            className="lang-switch"
            value={i18n.language}
            onChange={(e) => i18n.changeLanguage(e.target.value)}
          >
            <option value="en">English</option>
            <option value="ru">Русский</option>
          </select>
        </div>
      </div>
    </div>
  );
}
