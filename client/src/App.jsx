import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { WindowManagerProvider } from './components/WindowManager/WindowManager';
import { ToastProvider } from './components/Toast/ToastContext';
import { DialogProvider } from './components/Dialog/DialogContext';
import { checkStatus } from './services/api';
import InitPage from './pages/InitPage';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import EditorPage from './pages/EditorPage';

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="loading-screen">
        <span className="spinner spinner-lg" />
        <span>Loading...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

function PublicRoute({ children, requireUnauthed = false }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="loading-screen">
        <span className="spinner spinner-lg" />
        <span>Loading...</span>
      </div>
    );
  }

  if (requireUnauthed && isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}

function RootRedirect() {
  const navigate = useNavigate();
  const { isAuthenticated, loading } = useAuth();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (loading) return;

    checkStatus()
      .then((data) => {
        if (!data.initialized) {
          navigate('/init', { replace: true });
        } else if (isAuthenticated) {
          navigate('/dashboard', { replace: true });
        } else {
          navigate('/login', { replace: true });
        }
      })
      .catch(() => {
        // If API is down, go to init
        navigate('/init', { replace: true });
      })
      .finally(() => setChecking(false));
  }, [loading, isAuthenticated, navigate]);

  return (
    <div className="loading-screen">
      <span className="spinner spinner-lg" />
      <span>Loading...</span>
    </div>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route
        path="/init"
        element={
          <PublicRoute>
            <InitPage />
          </PublicRoute>
        }
      />
      <Route
        path="/login"
        element={
          <PublicRoute requireUnauthed>
            <LoginPage />
          </PublicRoute>
        }
      />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/:hashedId/editor"
        element={
          <ProtectedRoute>
            <EditorPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  const { i18n } = useTranslation();

  useEffect(() => {
    document.documentElement.lang = i18n.language || 'en';
  }, [i18n.language]);

  return (
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <DialogProvider>
            <AuthProvider>
              <WindowManagerProvider>
                <AppRoutes />
              </WindowManagerProvider>
            </AuthProvider>
          </DialogProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
