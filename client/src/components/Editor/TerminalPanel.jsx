import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { io } from 'socket.io-client';
import { useEditorStore } from '../../stores/editorStore';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import '@xterm/xterm/css/xterm.css';

const XTERM_THEMES = {
  lavender: { background: '#2B2440', foreground: '#E8E6F0', cursor: '#9181E2', cursorAccent: '#2B2440', selectionBackground: '#9181E244', black: '#2B2440', red: '#FF8B8B', green: '#7ED9A1', yellow: '#FFD275', blue: '#9181E2', magenta: '#B5A8F2', cyan: '#7ECFD9', white: '#E8E6F0', brightBlack: '#5A5470', brightRed: '#FFA5A5', brightGreen: '#98E8B8', brightYellow: '#FFE099', brightBlue: '#A799FF', brightMagenta: '#C8BFFF', brightCyan: '#98E8F0', brightWhite: '#FFFFFF' },
  mint: { background: '#1A2E28', foreground: '#E0F0EA', cursor: '#6BD0B3', cursorAccent: '#1A2E28', selectionBackground: '#6BD0B344', black: '#1A2E28', red: '#FF8B8B', green: '#6BD0B3', yellow: '#FFD275', blue: '#79B8D1', magenta: '#B5A8F2', cyan: '#8ADBC5', white: '#E0F0EA', brightBlack: '#3A5E50', brightRed: '#FFA5A5', brightGreen: '#8EE6CB', brightYellow: '#FFE099', brightBlue: '#9DCDE0', brightMagenta: '#C8BFFF', brightCyan: '#A8F0DD', brightWhite: '#FFFFFF' },
  peach: { background: '#2E2420', foreground: '#F0E6E0', cursor: '#FFB399', cursorAccent: '#2E2420', selectionBackground: '#FFB39944', black: '#2E2420', red: '#FF8B8B', green: '#98D8C8', yellow: '#FFD275', blue: '#79B8D1', magenta: '#FFD1C2', cyan: '#7ECFD9', white: '#F0E6E0', brightBlack: '#5E4A40', brightRed: '#FFA5A5', brightGreen: '#B0E8D8', brightYellow: '#FFE099', brightBlue: '#9DCDE0', brightMagenta: '#FFE0D5', brightCyan: '#98E8F0', brightWhite: '#FFFFFF' },
  ocean: { background: '#1A2830', foreground: '#E0EEF0', cursor: '#79B8D1', cursorAccent: '#1A2830', selectionBackground: '#79B8D144', black: '#1A2830', red: '#FF8B8B', green: '#88D6BF', yellow: '#FFD275', blue: '#79B8D1', magenta: '#9DCDE0', cyan: '#79B8D1', white: '#E0EEF0', brightBlack: '#3A5868', brightRed: '#FFA5A5', brightGreen: '#A0E6D0', brightYellow: '#FFE099', brightBlue: '#9DCDE0', brightMagenta: '#B5DEE8', brightCyan: '#98E8F0', brightWhite: '#FFFFFF' },
  dark: { background: '#1A1C2C', foreground: '#EBEBFF', cursor: '#A799FF', cursorAccent: '#1A1C2C', selectionBackground: '#A799FF44', black: '#1A1C2C', red: '#FF9B9B', green: '#8EE6B6', yellow: '#FFD885', blue: '#A799FF', magenta: '#C8BFFF', cyan: '#7ECFD9', white: '#EBEBFF', brightBlack: '#383D5C', brightRed: '#FFB5B5', brightGreen: '#A8F0C8', brightYellow: '#FFE5A0', brightBlue: '#BFB5FF', brightMagenta: '#DDD5FF', brightCyan: '#98E8F0', brightWhite: '#FFFFFF' },
};

const INITIAL_TERMINAL_ID = 'terminal-1';

function stripAnsi(value) {
  return value.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
}

function parseProblems(chunk) {
  const text = stripAnsi(chunk).replace(/\r/g, '\n');
  const problemRegex = /(?:(\S[^:\n]*):(\d+)(?::(\d+))?:\s*)?([^\n]*(?:error|warning|failed|traceback|exception)[^\n]*)/ig;
  const problems = [];
  let match;

  while ((match = problemRegex.exec(text)) !== null) {
    const message = match[4]?.trim();
    if (!message) continue;
    problems.push({
      file: match[1] || null,
      line: match[2] ? Number(match[2]) : null,
      column: match[3] ? Number(match[3]) : null,
      severity: /warning/i.test(message) ? 'warning' : 'error',
      message,
    });
  }

  return problems;
}

async function writeClipboardText(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) {
    console.warn('clipboard api copy:', err);
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch (err) {
    console.warn('fallback copy:', err);
  } finally {
    document.body.removeChild(textarea);
  }
  return copied;
}

export default function TerminalPanel() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { hashedId, terminalVisible, terminalHeight, setTerminalHeight, setTerminalVisible } = useEditorStore();
  const { currentTheme } = useTheme();
  const sessionsRef = useRef(new Map());
  const contextMenuRef = useRef(null);
  const refreshTreeTimeoutRef = useRef(null);
  const nextTerminalNumberRef = useRef(2);
  const dragStartRef = useRef({ y: 0, h: 0 });
  const [dragging, setDragging] = useState(false);
  const [activePanel, setActivePanel] = useState('terminal');
  const [maximized, setMaximized] = useState(false);
  const [fontSize, setFontSize] = useState(13);
  const [terminals, setTerminals] = useState([{ id: INITIAL_TERMINAL_ID, name: '1' }]);
  const [activeTerminalId, setActiveTerminalId] = useState(INITIAL_TERMINAL_ID);
  const [splitTerminalId, setSplitTerminalId] = useState(null);
  const [outputLines, setOutputLines] = useState([]);
  const [problems, setProblems] = useState([]);
  const [contextMenu, setContextMenu] = useState(null);
  const workspaceName = (user?.email || 'user').split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '_');

  const getTerminalName = useCallback((id) => {
    return terminals.find(term => term.id === id)?.name || id.replace('terminal-', '');
  }, [terminals]);

  const visibleTerminalIds = useMemo(() => {
    const ids = [activeTerminalId];
    if (splitTerminalId && splitTerminalId !== activeTerminalId && terminals.some(term => term.id === splitTerminalId)) {
      ids.push(splitTerminalId);
    }
    return ids;
  }, [activeTerminalId, splitTerminalId, terminals]);

  const scheduleTreeRefresh = useCallback(() => {
    clearTimeout(refreshTreeTimeoutRef.current);
    refreshTreeTimeoutRef.current = setTimeout(() => {
      useEditorStore.getState().fetchTree({ silent: true });
    }, 700);
  }, []);

  const fitTerminal = useCallback((id) => {
    const session = sessionsRef.current.get(id);
    if (!session) return;
    setTimeout(() => {
      try { session.fitAddon.fit(); } catch(e) {}
    }, 50);
  }, []);

  const fitVisibleTerminals = useCallback(() => {
    visibleTerminalIds.forEach(fitTerminal);
  }, [fitTerminal, visibleTerminalIds]);

  const disposeTerminalSession = useCallback((id) => {
    const session = sessionsRef.current.get(id);
    if (!session) return;
    try { session.socket.disconnect(); } catch(e) {}
    try { session.term.dispose(); } catch(e) {}
    sessionsRef.current.delete(id);
  }, []);

  const pasteIntoTerminal = useCallback(async (terminalId) => {
    const session = sessionsRef.current.get(terminalId);
    if (!session) return;
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        session.term.paste(text);
        session.term.focus();
      }
    } catch (err) {
      console.warn('paste into terminal:', err);
    }
    setContextMenu(null);
  }, []);

  const createTerminalSession = useCallback((id, element) => {
    if (!terminalVisible || !hashedId || !element || sessionsRef.current.has(id)) return;

    const theme = XTERM_THEMES[currentTheme] || XTERM_THEMES.dark;
    const term = new Terminal({
      fontSize,
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
      theme,
      cursorBlink: true,
      allowTransparency: true,
      scrollback: 5000,
      customKeyEventHandler: (event) => {
        const isCopy = (event.ctrlKey || event.metaKey) && event.shiftKey && event.code === 'KeyC';
        const isPaste = (event.ctrlKey || event.metaKey) && event.code === 'KeyV';
        if (event.type === 'keydown' && isCopy) {
          const selection = term.getSelection();
          if (selection) writeClipboardText(selection);
          return false;
        }
        if (event.type === 'keydown' && isPaste) {
          pasteIntoTerminal(id);
          return false;
        }
        return true;
      },
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(element);

    const token = localStorage.getItem('wide_token');
    const socket = io('/terminal', {
      auth: { token },
      transports: ['websocket'],
    });

    socket.on('connect', () => {
      socket.emit('terminal:start', { hashedId, cols: term.cols, rows: term.rows });
    });

    socket.on('terminal:output', (data) => {
      term.write(data);
    });

    socket.on('connect_error', (err) => {
      term.write(`\r\nConnection error: ${err.message}\r\n`);
    });

    term.onData((data) => {
      socket.emit('terminal:input', data);
      if (data.includes('\r') || data.includes('\n')) {
        scheduleTreeRefresh();
      }
    });

    term.onResize(({ cols, rows }) => {
      socket.emit('terminal:resize', { cols, rows });
    });

    sessionsRef.current.set(id, { term, fitAddon, socket });
    fitTerminal(id);
  }, [currentTheme, fitTerminal, fontSize, hashedId, pasteIntoTerminal, scheduleTreeRefresh, terminalVisible]);

  const setTerminalContainerRef = useCallback((id, element) => {
    if (element) {
      createTerminalSession(id, element);
    }
  }, [createTerminalSession]);

  const createTerminal = useCallback(({ splitFrom = null } = {}) => {
    const number = nextTerminalNumberRef.current;
    const id = `terminal-${number}`;
    nextTerminalNumberRef.current += 1;
    setTerminals(prev => [...prev, { id, name: String(number) }]);
    setActiveTerminalId(id);
    if (splitFrom) {
      setSplitTerminalId(splitFrom);
    }
    setActivePanel('terminal');
    return id;
  }, []);

  const splitTerminal = useCallback((sourceId = activeTerminalId) => {
    createTerminal({ splitFrom: sourceId });
    setContextMenu(null);
  }, [activeTerminalId, createTerminal]);

  const toggleSplit = useCallback(() => {
    if (splitTerminalId) {
      setSplitTerminalId(null);
      return;
    }
    splitTerminal(activeTerminalId);
  }, [activeTerminalId, splitTerminal, splitTerminalId]);

  const closeTerminalSession = useCallback((id) => {
    if (terminals.length <= 1) {
      setTerminalVisible(false);
      return;
    }

    disposeTerminalSession(id);
    setTerminals(prev => prev.filter(term => term.id !== id));
    if (splitTerminalId === id) setSplitTerminalId(null);
    if (activeTerminalId === id) {
      const next = terminals.find(term => term.id !== id);
      if (next) setActiveTerminalId(next.id);
    }
    setContextMenu(null);
  }, [activeTerminalId, disposeTerminalSession, setTerminalVisible, splitTerminalId, terminals]);

  useEffect(() => {
    if (terminalVisible) return;
    clearTimeout(refreshTreeTimeoutRef.current);
    sessionsRef.current.forEach((_session, id) => disposeTerminalSession(id));
    setContextMenu(null);
  }, [disposeTerminalSession, terminalVisible]);

  useEffect(() => {
    return () => {
      clearTimeout(refreshTreeTimeoutRef.current);
      sessionsRef.current.forEach((_session, id) => disposeTerminalSession(id));
    };
  }, [disposeTerminalSession]);

  useEffect(() => {
    sessionsRef.current.forEach(session => {
      session.term.options.fontSize = fontSize;
    });
    fitVisibleTerminals();
  }, [fitVisibleTerminals, fontSize]);

  useEffect(() => {
    if (!XTERM_THEMES[currentTheme]) return;
    sessionsRef.current.forEach(session => {
      session.term.options.theme = XTERM_THEMES[currentTheme];
    });
  }, [currentTheme]);

  useEffect(() => {
    fitVisibleTerminals();
  }, [activePanel, fitVisibleTerminals, maximized, terminalHeight]);

  useEffect(() => {
    const handleResize = () => {
      if (terminalVisible) fitVisibleTerminals();
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [fitVisibleTerminals, terminalVisible]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (contextMenu) setContextMenu(null);
        else if (maximized) setMaximized(false);
      }
    };
    const handleMouseDown = () => setContextMenu(null);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [contextMenu, maximized]);

  const handleDragStart = useCallback((e) => {
    e.preventDefault();
    setDragging(true);
    dragStartRef.current = { y: e.clientY, h: terminalHeight };
  }, [terminalHeight]);

  useEffect(() => {
    if (!dragging) return;
    const handleMove = (e) => {
      if (maximized) return;
      const delta = dragStartRef.current.y - e.clientY;
      setTerminalHeight(dragStartRef.current.h + delta);
    };
    const handleUp = () => {
      setDragging(false);
      fitVisibleTerminals();
    };
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleUp);
    return () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleUp);
    };
  }, [dragging, fitVisibleTerminals, maximized, setTerminalHeight]);

  const openContextMenu = useCallback((event, terminalId) => {
    event.preventDefault();
    const selection = sessionsRef.current.get(terminalId)?.term.getSelection() || '';
    setActiveTerminalId(terminalId);
    setActivePanel('terminal');
    setContextMenu({ x: event.clientX, y: event.clientY, terminalId, selection });
  }, []);

  useEffect(() => {
    if (!contextMenu || !contextMenuRef.current) return;
    const rect = contextMenuRef.current.getBoundingClientRect();
    const padding = 8;
    const nextX = Math.min(contextMenu.x, window.innerWidth - rect.width - padding);
    const nextY = Math.min(contextMenu.y, window.innerHeight - rect.height - padding);
    const clampedX = Math.max(padding, nextX);
    const clampedY = Math.max(padding, nextY);

    if (clampedX !== contextMenu.x || clampedY !== contextMenu.y) {
      setContextMenu(prev => prev ? { ...prev, x: clampedX, y: clampedY } : prev);
    }
  }, [contextMenu]);

  const copyTerminalSelection = useCallback(async (terminalId) => {
    const selection = contextMenu?.selection || sessionsRef.current.get(terminalId)?.term.getSelection();
    if (!selection) return;
    await writeClipboardText(selection);
    setContextMenu(null);
  }, [contextMenu]);

  if (!terminalVisible) return null;

  return (
    <div
      className={`ide-terminal-panel ${maximized ? 'maximized' : ''}`}
      style={maximized ? undefined : { height: terminalHeight }}
    >
      {!maximized && <div className="ide-terminal-resize-handle" onMouseDown={handleDragStart} />}
      <div className="ide-terminal-header">
        <div className="ide-terminal-tabs">
          {[
            { id: 'problems', label: t('editor.problems'), count: problems.length },
            { id: 'output', label: t('editor.output') },
            { id: 'terminal', label: t('editor.terminal') },
          ].map(tab => (
            <button
              key={tab.id}
              className={`ide-terminal-tab ${activePanel === tab.id ? 'active' : ''}`}
              onClick={() => setActivePanel(tab.id)}
            >
              {tab.label}
              {tab.count > 0 && <span className="ide-terminal-tab-count">{tab.count}</span>}
            </button>
          ))}
        </div>
        <div className="ide-terminal-title">{workspaceName}</div>
        <div className="ide-terminal-actions">
          <button className="ide-terminal-action-btn" onClick={() => createTerminal()} title={t('editor.newTerminal')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>
          <button className="ide-terminal-action-btn" onClick={toggleSplit} title={splitTerminalId ? t('editor.closeTerminalSplit') : t('editor.splitTerminal')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="M12 5v14" />
            </svg>
          </button>
          <button className="ide-terminal-action-btn" onClick={() => setFontSize(size => Math.max(10, size - 1))} title={t('editor.terminalZoomOut')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <path d="M8 11h6" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </button>
          <button className="ide-terminal-action-btn" onClick={() => setFontSize(13)} title={t('editor.terminalZoomReset')}>
            <span className="ide-terminal-font-size">{fontSize}</span>
          </button>
          <button className="ide-terminal-action-btn" onClick={() => setFontSize(size => Math.min(24, size + 1))} title={t('editor.terminalZoomIn')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <path d="M8 11h6" />
              <path d="M11 8v6" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </button>
          <button className="ide-terminal-action-btn" onClick={() => setMaximized(value => !value)} title={maximized ? t('editor.restoreTerminal') : t('editor.maximizeTerminal')}>
            {maximized ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3v5H3" />
                <path d="M16 3v5h5" />
                <path d="M8 21v-5H3" />
                <path d="M16 21v-5h5" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 8V3h5" />
                <path d="M21 8V3h-5" />
                <path d="M3 16v5h5" />
                <path d="M21 16v5h-5" />
              </svg>
            )}
          </button>
          {(outputLines.length > 0 || problems.length > 0) && (
            <button
              className="ide-terminal-action-btn"
              onClick={() => {
                setOutputLines([]);
                setProblems([]);
              }}
              title={t('editor.clearOutput')}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 6h18" />
                <path d="M8 6V4h8v2" />
                <path d="M6 6l1 16h10l1-16" />
              </svg>
            </button>
          )}
          <button className="ide-terminal-action-btn" onClick={() => setTerminalVisible(false)} title={t('editor.closeTerminal')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>
      <div className="ide-terminal-body">
        <div className="ide-terminal-workspace" style={{ display: activePanel === 'terminal' ? 'flex' : 'none' }}>
          <div className="ide-terminal-session-bar">
            <div className="ide-terminal-session-tabs">
              {terminals.map(term => (
                <button
                  key={term.id}
                  className={`ide-terminal-session-tab ${activeTerminalId === term.id ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTerminalId(term.id);
                    fitTerminal(term.id);
                  }}
                  onContextMenu={(event) => openContextMenu(event, term.id)}
                >
                  <span>{t('editor.terminalSession')} {term.name}</span>
                  {terminals.length > 1 && (
                    <span
                      className="ide-terminal-session-close"
                      onClick={(event) => {
                        event.stopPropagation();
                        closeTerminalSession(term.id);
                      }}
                    >
                      x
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
          <div className={`ide-terminal-grid ${visibleTerminalIds.length > 1 ? 'split' : ''}`}>
            {terminals.map(term => {
              const visible = visibleTerminalIds.includes(term.id);
              return (
                <div
                  key={term.id}
                  className={`ide-terminal-pane ${activeTerminalId === term.id ? 'active' : ''}`}
                  style={{ display: visible ? 'block' : 'none' }}
                  onMouseDown={() => setActiveTerminalId(term.id)}
                  onContextMenu={(event) => openContextMenu(event, term.id)}
                >
                  <div className="ide-terminal-xterm" ref={(element) => setTerminalContainerRef(term.id, element)} />
                </div>
              );
            })}
          </div>
        </div>
        {activePanel === 'output' && (
          <div className="ide-output-view">
            {outputLines.length === 0 ? (
              <div className="ide-output-empty">{t('editor.noOutput')}</div>
            ) : outputLines.map((line, index) => (
              <div key={`${index}-${line}`} className="ide-output-line">{line}</div>
            ))}
          </div>
        )}
        {activePanel === 'problems' && (
          <div className="ide-problems-view">
            {problems.length === 0 ? (
              <div className="ide-output-empty">{t('editor.noProblems')}</div>
            ) : problems.map((problem, index) => (
              <button
                key={`${index}-${problem.message}`}
                className={`ide-problem-row ${problem.severity}`}
                onClick={() => {
                  if (problem.file) {
                    useEditorStore.getState().openFile(
                      problem.file,
                      problem.file.split('/').pop(),
                      problem.line
                    );
                  }
                }}
              >
                <span className="ide-problem-severity">{problem.severity === 'warning' ? 'WARN' : 'ERR'}</span>
                <span className="ide-problem-message">{problem.message}</span>
                {problem.file && (
                  <span className="ide-problem-location">
                    {problem.file}{problem.line ? `:${problem.line}` : ''}{problem.column ? `:${problem.column}` : ''}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="ide-context-menu ide-terminal-context-menu"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <button onClick={() => copyTerminalSelection(contextMenu.terminalId)}>{t('editor.copy')}</button>
          <button onClick={() => pasteIntoTerminal(contextMenu.terminalId)}>{t('editor.paste')}</button>
          <div className="ide-context-separator" />
          <button onClick={() => { createTerminal(); setContextMenu(null); }}>{t('editor.newTerminal')}</button>
          <button onClick={() => splitTerminal(contextMenu.terminalId)}>{t('editor.splitTerminal')}</button>
          <button
            onClick={() => {
              setSplitTerminalId(null);
              setContextMenu(null);
            }}
            disabled={!splitTerminalId}
          >
            {t('editor.closeTerminalSplit')}
          </button>
          <div className="ide-context-separator" />
          <button onClick={() => { setFontSize(size => Math.min(24, size + 1)); setContextMenu(null); }}>{t('editor.terminalZoomIn')}</button>
          <button onClick={() => { setFontSize(size => Math.max(10, size - 1)); setContextMenu(null); }}>{t('editor.terminalZoomOut')}</button>
          <button onClick={() => { setFontSize(13); setContextMenu(null); }}>{t('editor.terminalZoomReset')}</button>
          <div className="ide-context-separator" />
          <button onClick={() => { setMaximized(value => !value); setContextMenu(null); }}>
            {maximized ? t('editor.restoreTerminal') : t('editor.maximizeTerminal')}
          </button>
          <button onClick={() => closeTerminalSession(contextMenu.terminalId)}>{t('editor.closeTerminalSession')}</button>
        </div>
      )}
    </div>
  );
}
