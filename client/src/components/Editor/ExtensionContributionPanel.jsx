import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getEditorExtensionDetails, getEditorExtensionWebview } from '../../services/api';
import { useEditorStore } from '../../stores/editorStore';

function ExtensionIcon({ extension }) {
  const icon = extension?.files?.icon;
  if (icon) return <img className="ide-extension-icon-img" src={icon} alt="" loading="lazy" />;
  const letters = (extension?.displayName || extension?.name || 'EX').slice(0, 2).toUpperCase();
  return <span className="ide-extension-icon-fallback">{letters}</span>;
}

export default function ExtensionContributionPanel({ extensionId }) {
  const { t } = useTranslation();
  const { hashedId } = useEditorStore();
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(false);
  const [webviewLoading, setWebviewLoading] = useState(false);
  const [error, setError] = useState('');
  const [webviewError, setWebviewError] = useState('');
  const [webviewHtml, setWebviewHtml] = useState('');
  const [selectedViewId, setSelectedViewId] = useState(null);

  useEffect(() => {
    if (!hashedId || !extensionId) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    setSelectedViewId(null);

    getEditorExtensionDetails(hashedId, extensionId)
      .then(data => {
        if (!cancelled) setDetails(data);
      })
      .catch(err => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [hashedId, extensionId]);

  const extension = details?.extension;
  const runtime = details?.runtime || {};
  const activityContainer = runtime.viewsContainers?.activitybar?.[0] || null;
  const containerId = activityContainer?.id || Object.keys(runtime.views || {})[0] || null;
  const views = useMemo(() => {
    const containerViews = containerId ? runtime.views?.[containerId] || [] : [];
    return containerViews.length ? containerViews : Object.values(runtime.views || {}).flat();
  }, [containerId, runtime.views]);
  const selectedView = views.find(view => view.id === selectedViewId) || views[0] || null;
  const title = activityContainer?.title || extension?.displayName || extensionId;

  useEffect(() => {
    if (!hashedId || !extensionId || !selectedView?.id || selectedView.type !== 'webview') {
      setWebviewHtml('');
      setWebviewError('');
      return undefined;
    }

    let cancelled = false;
    setWebviewLoading(true);
    setWebviewError('');
    getEditorExtensionWebview(hashedId, extensionId, selectedView.id)
      .then(data => {
        if (!cancelled) setWebviewHtml(data.html || '');
      })
      .catch(err => {
        if (!cancelled) {
          setWebviewHtml('');
          setWebviewError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setWebviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [hashedId, extensionId, selectedView?.id, selectedView?.type]);

  useEffect(() => {
    const handleWebviewMessage = (event) => {
      const payload = event.data;
      const message = payload?.message || payload;
      if (payload?.type !== 'wide:vscode-webview-message' || message?.type !== 'grpc_request') return;

      const request = message.grpc_request;
      if (!request?.request_id) return;
      event.source?.postMessage({
        type: 'grpc_response',
        grpc_response: {
          request_id: request.request_id,
          is_streaming: false,
          error: 'WIDE extension host bridge is not connected yet.',
        },
      }, '*');
    };

    window.addEventListener('message', handleWebviewMessage);
    return () => window.removeEventListener('message', handleWebviewMessage);
  }, []);

  return (
    <div className="ide-extension-contribution-panel">
      <div className="ide-file-tree-header">
        <span className="ide-file-tree-title">{title}</span>
      </div>

      {loading && <div className="ide-search-status">{t('common.loading')}</div>}
      {error && <div className="ide-extension-error">{error}</div>}

      {!loading && !error && details && (
        <>
          <div className="ide-extension-contribution-head compact">
            <div className="ide-extension-icon"><ExtensionIcon extension={extension} /></div>
            <div className="ide-extension-body">
              <div className="ide-extension-name">{title}</div>
              <div className="ide-extension-meta">{extension.id}</div>
            </div>
          </div>

          {views.length > 1 && (
            <div className="ide-extension-view-tabs">
              {views.map(view => (
                <button
                  className={selectedView?.id === view.id ? 'active' : ''}
                  key={view.id}
                  onClick={() => setSelectedViewId(view.id)}
                >
                  {view.name || view.id}
                </button>
              ))}
            </div>
          )}

          {selectedView ? (
            <div className="ide-extension-webview-shell">
              <div className="ide-extension-webview-title">{selectedView.name || title}</div>
              <div className="ide-extension-webview-frame">
                {selectedView.type === 'webview' ? (
                  <>
                    {webviewLoading && <div className="ide-search-status">{t('common.loading')}</div>}
                    {webviewError && <div className="ide-extension-error">{webviewError}</div>}
                    {!webviewLoading && !webviewError && webviewHtml && (
                      <iframe
                        className="ide-extension-webview-iframe"
                        sandbox="allow-scripts allow-forms allow-same-origin allow-downloads"
                        srcDoc={webviewHtml}
                        title={selectedView.name || title}
                      />
                    )}
                  </>
                ) : (
                  <div className="ide-extension-empty">{t('editor.noViews')}</div>
                )}
              </div>
            </div>
          ) : (
            <div className="ide-extension-empty">{t('editor.noViews')}</div>
          )}
        </>
      )}
    </div>
  );
}
