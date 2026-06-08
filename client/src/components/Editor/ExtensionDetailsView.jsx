import { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useTranslation } from 'react-i18next';
import {
  getEditorExtensionDetails,
  getInstalledExtensions,
  installOpenVsxExtension,
  uninstallEditorExtension,
} from '../../services/api';
import { useEditorStore } from '../../stores/editorStore';

function ExtensionIcon({ extension }) {
  const icon = extension?.files?.icon;
  if (icon) return <img className="ide-extension-icon-img" src={icon} alt="" loading="lazy" />;
  const letters = (extension?.displayName || extension?.name || 'EX').slice(0, 2).toUpperCase();
  return <span className="ide-extension-icon-fallback">{letters}</span>;
}

function htmlToMarkdownLinks(value) {
  return value.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => {
    const label = text.replace(/<[^>]+>/g, '').trim() || href;
    return `[${label}](${href})`;
  });
}

function normalizeReadme(markdown) {
  if (!markdown) return '';
  return htmlToMarkdownLinks(markdown)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|table|tbody|tr|td|th|sub|strong)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<\/li>/gi, '\n')
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '# $1\n')
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '## $1\n')
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '### $1\n')
    .replace(/<img\b[^>]*alt=["']([^"']*)["'][^>]*>/gi, '$1')
    .replace(/<img\b[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export default function ExtensionDetailsView() {
  const { t } = useTranslation();
  const {
    hashedId,
    selectedExtensionId,
    selectedExtensionMode,
    selectedExtensionPreview,
    setSelectedExtension,
    openExtensionActivity,
    closeSelectedExtension,
  } = useEditorStore();
  const [details, setDetails] = useState(null);
  const [installedExtensions, setInstalledExtensions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [actionId, setActionId] = useState(null);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!hashedId || !selectedExtensionId) {
      setDetails(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.allSettled([
      getEditorExtensionDetails(hashedId, selectedExtensionId),
      getInstalledExtensions(hashedId),
    ])
      .then(([detailsResult, installedResult]) => {
        if (cancelled) return;
        const installedItems = installedResult.status === 'fulfilled'
          ? installedResult.value.extensions || []
          : [];
        if (installedResult.status === 'fulfilled') {
          setInstalledExtensions(installedItems);
        } else {
          setInstalledExtensions([]);
        }
        if (detailsResult.status === 'fulfilled') {
          setDetails(detailsResult.value);
          return;
        }
        const fallbackExtension = selectedExtensionPreview || installedItems.find(item => item.id === selectedExtensionId);
        setError(fallbackExtension ? '' : detailsResult.reason?.message || 'Failed to load extension details');
        setDetails(fallbackExtension ? {
          extension: fallbackExtension,
          installed: false,
          manifest: null,
          readme: '',
          runtime: {},
          supportedContributions: [],
        } : null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hashedId, selectedExtensionId, selectedExtensionPreview, refreshKey]);

  const readme = useMemo(() => normalizeReadme(details?.readme), [details?.readme]);
  const installedExtension = useMemo(
    () => installedExtensions.find(item => item.id === selectedExtensionId),
    [installedExtensions, selectedExtensionId]
  );
  const extension = installedExtension || details?.extension || selectedExtensionPreview;
  const isInstalled = Boolean(installedExtension || details?.installed);
  const manifest = details?.manifest || {};

  const reloadDetails = () => setRefreshKey(key => key + 1);

  const handleInstall = async () => {
    if (!hashedId || !extension?.namespace || !extension?.name) return;
    setActionId('install');
    setError('');
    try {
      await installOpenVsxExtension(hashedId, {
        namespace: extension.namespace,
        name: extension.name,
      });
      window.dispatchEvent(new CustomEvent('wideExtensionsChanged'));
      reloadDetails();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionId(null);
    }
  };

  const handleUninstall = async () => {
    if (!hashedId || !extension?.id) return;
    setActionId('uninstall');
    setError('');
    try {
      await uninstallEditorExtension(hashedId, extension.id);
      window.dispatchEvent(new CustomEvent('wideExtensionsChanged'));
      reloadDetails();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionId(null);
    }
  };

  if (!selectedExtensionId) {
    return (
      <div className="ide-extension-detail-empty">
        <span>{t('editor.selectExtension')}</span>
      </div>
    );
  }

  return (
    <div className="ide-extension-detail-view">
      <div className="ide-extension-detail-toolbar">
        <div className="ide-extension-detail-title">{extension?.displayName || selectedExtensionId}</div>
        <button className="ide-tree-action-btn" onClick={closeSelectedExtension} title={t('common.close')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>

      {loading && <div className="ide-search-status">{t('common.loading')}</div>}
      {error && extension && <div className="ide-extension-error inline">{error}</div>}
      {error && !extension && <div className="ide-extension-error">{error}</div>}

      {!loading && extension && (
        <>
          <div className="ide-extension-detail-hero">
            <div className="ide-extension-icon large"><ExtensionIcon extension={extension} /></div>
            <div className="ide-extension-body">
              <div className="ide-extension-name-row">
                <span className="ide-extension-detail-name">{extension.displayName}</span>
              </div>
              <div className="ide-extension-meta">{extension.id} · {extension.version}</div>
              <div className="ide-extension-detail-summary">{extension.description}</div>
              <div className="ide-extension-detail-actions">
                {isInstalled ? (
                  <>
                    <button className="btn btn-primary ide-extension-detail-action" onClick={() => openExtensionActivity(selectedExtensionId)}>
                      {t('editor.open')}
                    </button>
                    <button
                      className="btn btn-secondary ide-extension-detail-action"
                      disabled={Boolean(actionId)}
                      onClick={handleInstall}
                    >
                      {actionId === 'install' ? t('common.loading') : t('editor.reinstall')}
                    </button>
                    <button
                      className="btn btn-secondary ide-extension-detail-action"
                      disabled={Boolean(actionId)}
                      onClick={handleUninstall}
                    >
                      {actionId === 'uninstall' ? t('common.loading') : t('editor.uninstall')}
                    </button>
                  </>
                ) : (
                  <button
                    className="btn btn-primary ide-extension-detail-action"
                    disabled={Boolean(actionId)}
                    onClick={handleInstall}
                  >
                    {actionId === 'install' ? t('common.loading') : t('editor.install')}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="ide-extension-tabs detail">
            <button className={selectedExtensionMode === 'overview' ? 'active' : ''} onClick={() => setSelectedExtension(selectedExtensionId, 'overview')}>
              {t('editor.description')}
            </button>
            <button className={selectedExtensionMode === 'manifest' ? 'active' : ''} onClick={() => setSelectedExtension(selectedExtensionId, 'manifest')}>
              Manifest
            </button>
          </div>

          {selectedExtensionMode === 'overview' && (
            <div className="ide-extension-readme markdown-body">
              {readme ? (
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    a: ({ node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
                  }}
                >
                  {readme}
                </ReactMarkdown>
              ) : (
                <p>{extension.description}</p>
              )}
            </div>
          )}

          {selectedExtensionMode === 'manifest' && (
            <pre className="ide-extension-manifest">{JSON.stringify(manifest, null, 2)}</pre>
          )}
        </>
      )}
    </div>
  );
}
