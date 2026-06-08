import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditorStore } from '../../stores/editorStore';
import {
  getInstalledExtensions,
  installOpenVsxExtension,
  searchOpenVsxExtensions,
  uninstallEditorExtension,
} from '../../services/api';

function ExtensionIcon({ extension }) {
  const icon = extension?.files?.icon;
  if (icon) {
    return <img className="ide-extension-icon-img" src={icon} alt="" loading="lazy" />;
  }
  const letters = (extension?.displayName || extension?.name || 'EX').slice(0, 2).toUpperCase();
  return <span className="ide-extension-icon-fallback">{letters}</span>;
}

function formatDownloads(value) {
  const count = Number(value || 0);
  if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
  if (count >= 1000) return `${Math.round(count / 1000)}K`;
  return String(count);
}

export default function ExtensionsPanel() {
  const { t } = useTranslation();
  const { hashedId, selectedExtensionId, setSelectedExtension, openExtensionActivity, closeSelectedExtension } = useEditorStore();
  const [query, setQuery] = useState('');
  const [installed, setInstalled] = useState([]);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [installingId, setInstallingId] = useState(null);
  const [error, setError] = useState('');

  const installedIds = useMemo(() => new Set(installed.map(item => item.id)), [installed]);

  const loadInstalled = async () => {
    if (!hashedId) return;
    try {
      const data = await getInstalledExtensions(hashedId);
      setInstalled(data.extensions || []);
    } catch (err) {
      setError(err.message);
    }
  };

  const runSearch = async (nextQuery = query) => {
    if (!hashedId || !nextQuery.trim()) {
      setResults([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await searchOpenVsxExtensions(hashedId, nextQuery.trim());
      setResults(data.extensions || []);
    } catch (err) {
      setError(err.message);
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInstalled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hashedId]);

  const openDetails = async (extension, mode = 'overview') => {
    if (!hashedId || !extension?.id) return;
    setError('');
    setSelectedExtension(extension.id, mode, extension);
  };

  const handleInstall = async (extension) => {
    setInstallingId(extension.id);
    setError('');
    try {
      await installOpenVsxExtension(hashedId, {
        namespace: extension.namespace,
        name: extension.name,
      });
      await loadInstalled();
      window.dispatchEvent(new CustomEvent('wideExtensionsChanged'));
      setSelectedExtension(extension.id, 'overview', extension);
    } catch (err) {
      setError(err.message);
    } finally {
      setInstallingId(null);
    }
  };

  const handleUninstall = async (extension) => {
    setInstallingId(extension.id);
    setError('');
    try {
      await uninstallEditorExtension(hashedId, extension.id);
      await loadInstalled();
      window.dispatchEvent(new CustomEvent('wideExtensionsChanged'));
      if (selectedExtensionId === extension.id) closeSelectedExtension();
    } catch (err) {
      setError(err.message);
    } finally {
      setInstallingId(null);
    }
  };

  return (
    <div className="ide-extensions-panel">
      <div className="ide-file-tree-header">
        <span className="ide-file-tree-title">{t('editor.extensions')}</span>
      </div>

      <div className="ide-extension-warning">
        <strong>{t('editor.extensionsCompatibilityTitle')}</strong>
        <span>{t('editor.extensionsCompatibilityBody')}</span>
      </div>

      <div className="ide-extension-section">
        <div className="ide-extension-section-title">{t('editor.installedExtensions')}</div>
        {installed.map(extension => (
          <div className={`ide-extension-item ${selectedExtensionId === extension.id ? 'active' : ''}`} key={extension.id}>
            <div className="ide-extension-icon"><ExtensionIcon extension={extension} /></div>
            <div className="ide-extension-body">
              <div className="ide-extension-name-row">
                <span className="ide-extension-name">{extension.displayName}</span>
              </div>
              <div className="ide-extension-meta">{extension.id} · {extension.version}</div>
              <button className="ide-extension-description" onClick={() => openDetails(extension, 'overview')}>
                {extension.description}
              </button>
              <div className="ide-extension-actions">
                <button className="btn btn-primary ide-extension-action" onClick={() => openExtensionActivity(extension.id)}>
                  {t('editor.open')}
                </button>
                <button
                  className="btn btn-secondary ide-extension-action"
                  disabled={installingId === extension.id}
                  onClick={() => handleUninstall(extension)}
                >
                  {installingId === extension.id ? t('common.loading') : t('editor.uninstall')}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="ide-extension-section">
        <div className="ide-extension-section-title">Open VSX</div>
        <div className="ide-extension-search-row">
          <input
            className="ide-search-input"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') runSearch();
            }}
            placeholder={t('editor.extensionSearchPlaceholder')}
          />
          <button className="btn btn-secondary ide-extension-search-btn" onClick={() => runSearch()}>
            {t('common.search')}
          </button>
        </div>

        {error && <div className="ide-extension-error">{error}</div>}
        {loading && <div className="ide-search-status">{t('common.loading')}</div>}
        {!loading && results.map(extension => {
          const isInstalled = installedIds.has(extension.id);
          return (
            <div className={`ide-extension-item ${selectedExtensionId === extension.id ? 'active' : ''}`} key={extension.id}>
              <div className="ide-extension-icon"><ExtensionIcon extension={extension} /></div>
              <div className="ide-extension-body">
                <div className="ide-extension-name-row">
                  <span className="ide-extension-name">{extension.displayName}</span>
                </div>
                <div className="ide-extension-meta">
                  {extension.id} · {extension.version} · {formatDownloads(extension.downloadCount)}
                </div>
                <button className="ide-extension-description" onClick={() => openDetails(extension, 'overview')}>
                  {extension.description}
                </button>
                <div className="ide-extension-actions">
                  <button className="btn btn-secondary ide-extension-action" onClick={() => isInstalled ? openExtensionActivity(extension.id) : openDetails(extension, 'overview')}>
                    {isInstalled ? t('editor.open') : t('editor.description')}
                  </button>
                  <button
                    className="btn btn-secondary ide-extension-action"
                    disabled={isInstalled || installingId === extension.id}
                    onClick={() => handleInstall(extension)}
                  >
                    {isInstalled ? t('editor.installed') : installingId === extension.id ? t('common.loading') : t('editor.install')}
                  </button>
                  {isInstalled && (
                    <button
                      className="btn btn-secondary ide-extension-action"
                      disabled={installingId === extension.id}
                      onClick={() => handleUninstall(extension)}
                    >
                      {installingId === extension.id ? t('common.loading') : t('editor.uninstall')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
