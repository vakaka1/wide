import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { browseFilesystem } from '../services/api';

const FolderIcon = ({ open }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill={open ? 'var(--accent-primary)' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
  </svg>
);

const ChevronRight = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="9 18 15 12 9 6"></polyline>
  </svg>
);

const ChevronUp = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="18 15 12 9 6 15"></polyline>
  </svg>
);

const HomeIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
    <polyline points="9 22 9 12 15 12 15 22"></polyline>
  </svg>
);

export default function FolderBrowserDialog({ onSelect, onClose }) {
  const { t } = useTranslation();
  const [currentPath, setCurrentPath] = useState('/');
  const [dirs, setDirs] = useState([]);
  const [parent, setParent] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [manualPath, setManualPath] = useState('/');

  const browse = useCallback(async (p) => {
    setLoading(true);
    setError('');
    try {
      const res = await browseFilesystem(p);
      setCurrentPath(res.current);
      setManualPath(res.current);
      setDirs(res.dirs || []);
      setParent(res.parent);
      setSelected(res.current);
    } catch (err) {
      setError(err.message || 'Cannot open directory');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    browse('/');
  }, [browse]);

  const handleManualGo = (e) => {
    e.preventDefault();
    if (manualPath.trim()) browse(manualPath.trim());
  };

  // Breadcrumb segments
  const segments = currentPath === '/' ? [] : currentPath.split('/').filter(Boolean);

  return (
    <div style={{
      position: 'fixed',
      top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(0,0,0,0.65)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 10000,
      backdropFilter: 'blur(6px)',
    }}>
      <div style={{
        background: 'var(--bg-secondary)',
        borderRadius: 20,
        border: '1px solid var(--border-primary)',
        boxShadow: 'var(--shadow-window)',
        width: 560,
        maxWidth: '95vw',
        height: 520,
        maxHeight: '85vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}>
        {/* Header — fixed height, never shrinks */}
        <div style={{
          padding: '20px 24px 16px',
          borderBottom: '1px solid var(--border-primary)',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
              {t('projects.folderBrowserTitle') || 'Select Server Folder'}
            </h3>
            <button
              className="btn btn-secondary"
              onClick={onClose}
              style={{ padding: '4px 8px', fontSize: 12 }}
            >
              ✕
            </button>
          </div>

          {/* Breadcrumb — horizontal scroll, never wraps */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 13,
            color: 'var(--text-secondary)',
            overflowX: 'auto',
            overflowY: 'hidden',
            flexShrink: 0,
            height: 28,
            scrollbarWidth: 'none',
          }}>
            <button
              onClick={() => browse('/')}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', padding: '2px 4px' }}
              title="Root"
            >
              <HomeIcon />
            </button>
            {segments.map((seg, i) => {
              const pathTo = '/' + segments.slice(0, i + 1).join('/');
              return (
                <span key={pathTo} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <ChevronRight />
                  <button
                    onClick={() => browse(pathTo)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: i === segments.length - 1 ? 'var(--text-primary)' : 'var(--accent-primary)',
                      fontWeight: i === segments.length - 1 ? 600 : 400,
                      fontSize: 13,
                      padding: '2px 4px',
                      borderRadius: 4,
                    }}
                  >
                    {seg}
                  </button>
                </span>
              );
            })}
          </div>

          {/* Manual path input */}
          <form onSubmit={handleManualGo} style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="form-control"
              value={manualPath}
              onChange={e => setManualPath(e.target.value)}
              placeholder="/path/to/folder"
              style={{ flex: 1, fontSize: 13, padding: '6px 10px', fontFamily: 'monospace' }}
            />
            <button type="submit" className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: 12, whiteSpace: 'nowrap' }}>
              {t('projects.folderBrowserGo') || 'Go'}
            </button>
          </form>
        </div>

        {/* Directory listing */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
          {loading && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 32 }}>
              <span className="spinner"></span>
            </div>
          )}
          {error && !loading && (
            <div style={{ padding: '16px 24px', color: 'var(--accent-danger)', fontSize: 13 }}>
              ⚠ {error}
            </div>
          )}
          {!loading && !error && (
            <>
              {parent !== null && (
                <button
                  onClick={() => browse(parent)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 24px',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--text-secondary)',
                    fontSize: 13,
                    textAlign: 'left',
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-tertiary)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'none'}
                >
                  <ChevronUp />
                  <span style={{ fontFamily: 'monospace' }}>..</span>
                </button>
              )}
              {dirs.length === 0 && (
                <div style={{ padding: '16px 24px', color: 'var(--text-tertiary)', fontSize: 13 }}>
                  {t('projects.folderBrowserEmpty') || 'No subdirectories'}
                </div>
              )}
              {dirs.map(dir => {
                const fullPath = currentPath === '/' ? `/${dir}` : `${currentPath}/${dir}`;
                const isSelected = selected === fullPath;
                return (
                  <button
                    key={dir}
                    onClick={() => { setSelected(fullPath); setManualPath(fullPath); }}
                    onDoubleClick={() => browse(fullPath)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 24px',
                      background: isSelected ? 'var(--bg-tertiary)' : 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: isSelected ? 'var(--accent-primary)' : 'var(--text-primary)',
                      fontSize: 13,
                      textAlign: 'left',
                      fontWeight: isSelected ? 600 : 400,
                      borderLeft: isSelected ? '3px solid var(--accent-primary)' : '3px solid transparent',
                      transition: 'all 0.1s',
                    }}
                    onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = 'var(--bg-tertiary)'; }}
                    onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = 'none'; }}
                    title="Click to select, double-click to open"
                  >
                    <FolderIcon open={isSelected} />
                    <span style={{ fontFamily: 'monospace', flex: 1 }}>{dir}</span>
                    <span style={{ opacity: 0.4, fontSize: 11 }}>→</span>
                  </button>
                );
              })}
            </>
          )}
        </div>

        {/* Selected path display & actions — fixed height footer */}
        <div style={{
          padding: '16px 24px',
          borderTop: '1px solid var(--border-primary)',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          flexShrink: 0,
        }}>
          <div style={{
            background: 'var(--bg-primary)',
            borderRadius: 8,
            padding: '10px 14px',
            fontSize: 13,
            fontFamily: 'monospace',
            color: selected ? 'var(--accent-primary)' : 'var(--text-tertiary)',
            border: '1px solid var(--border-primary)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}>
            {selected || (t('projects.folderBrowserNone') || 'No folder selected')}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button className="btn btn-secondary" onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button
              className="btn btn-primary"
              disabled={!selected}
              onClick={() => { if (selected) onSelect(selected); }}
            >
              {t('projects.folderBrowserSelect') || 'Select This Folder'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
