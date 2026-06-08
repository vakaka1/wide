import { useRef, useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditorStore } from '../../stores/editorStore';
import { useWindowManager } from '../WindowManager/WindowManager';
import { useDialog } from '../Dialog/DialogContext';
import EditorHeader from './EditorHeader';
import ActivityBar from './ActivityBar';
import FileTree from './FileTree';
import ExtensionDetailsView from './ExtensionDetailsView';
import EditorTabs from './EditorTabs';
import MonacoEditorWrapper from './MonacoEditor';
import EditorFindReplacePanel from './EditorFindReplacePanel';
import TerminalPanel from './TerminalPanel';
import EditorStatusBar from './EditorStatusBar';
import Window from '../WindowManager/Window';

export default function EditorLayout() {
  const { t } = useTranslation();
  const { prompt } = useDialog();
  const {
    sidebarPanel,
    sidebarWidth,
    setSidebarWidth,
    setSidebarPanel,
    toggleTerminal,
    activeFile,
    selectedExtensionId,
    saveFile,
    saveAllFiles,
  } = useEditorStore();
  const { windows } = useWindowManager();
  const editorRef = useRef(null);
  const [resizingSidebar, setResizingSidebar] = useState(false);
  const [findPanelMode, setFindPanelMode] = useState(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [cursorPosition, setCursorPosition] = useState({ lineNumber: 1, column: 1 });
  const [editorOptions, setEditorOptions] = useState({
    fontSize: 14,
    lineNumbers: 'on',
    minimap: true,
    renderWhitespace: 'selection',
    wordWrap: 'off',
  });
  const dragRef = useRef({ startX: 0, startW: sidebarWidth });

  const handleSidebarDragStart = useCallback((e) => {
    e.preventDefault();
    setResizingSidebar(true);
    dragRef.current = { startX: e.clientX, startW: sidebarWidth };
  }, [sidebarWidth]);

  useEffect(() => {
    if (!resizingSidebar) return;
    const handleMove = (e) => {
      const delta = e.clientX - dragRef.current.startX;
      setSidebarWidth(dragRef.current.startW + delta);
    };
    const handleUp = () => setResizingSidebar(false);
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleUp);
    return () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleUp);
    };
  }, [resizingSidebar, setSidebarWidth]);

  const runEditorAction = useCallback((actionId) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    editor.trigger('wide', actionId);
  }, []);

  const handleEditorCommand = useCallback(async (command) => {
    switch (command) {
      case 'toggleSidebar':
        setSidebarPanel(sidebarPanel ? null : 'explorer');
        break;
      case 'toggleTerminal':
        toggleTerminal();
        break;
      case 'toggleMinimap':
        setEditorOptions(prev => ({ ...prev, minimap: !prev.minimap }));
        break;
      case 'toggleWordWrap':
        setEditorOptions(prev => ({ ...prev, wordWrap: prev.wordWrap === 'on' ? 'off' : 'on' }));
        break;
      case 'toggleLineNumbers':
        setEditorOptions(prev => ({ ...prev, lineNumbers: prev.lineNumbers === 'on' ? 'off' : 'on' }));
        break;
      case 'toggleWhitespace':
        setEditorOptions(prev => ({
          ...prev,
          renderWhitespace: prev.renderWhitespace === 'all' ? 'selection' : 'all',
        }));
        break;
      case 'zoomIn':
        setEditorOptions(prev => ({ ...prev, fontSize: Math.min(24, prev.fontSize + 1) }));
        break;
      case 'zoomOut':
        setEditorOptions(prev => ({ ...prev, fontSize: Math.max(10, prev.fontSize - 1) }));
        break;
      case 'resetZoom':
        setEditorOptions(prev => ({ ...prev, fontSize: 14 }));
        break;
      case 'formatDocument':
        runEditorAction('editor.action.formatDocument');
        break;
      case 'commentLine':
        runEditorAction('editor.action.commentLine');
        break;
      case 'duplicateSelection':
        runEditorAction('editor.action.copyLinesDownAction');
        break;
      case 'deleteLine':
        runEditorAction('editor.action.deleteLines');
        break;
      case 'renameSymbol':
        runEditorAction('editor.action.rename');
        break;
      case 'goToDefinition':
        runEditorAction('editor.action.revealDefinition');
        break;
      case 'goToLine': {
        const line = await prompt(t('editor.goToLinePrompt'));
        const lineNumber = Number(line);
        const editor = editorRef.current;
        if (editor && Number.isInteger(lineNumber) && lineNumber > 0) {
          editor.revealLineInCenter(lineNumber);
          editor.setPosition({ lineNumber, column: 1 });
          editor.focus();
        }
        break;
      }
      case 'find':
        setFindPanelMode('find');
        break;
      case 'replace':
        setFindPanelMode('replace');
        break;
      case 'save':
        if (activeFile) saveFile(activeFile);
        break;
      case 'saveAll':
        saveAllFiles();
        break;
      case 'commandPalette':
        setCommandQuery('');
        setCommandPaletteOpen(true);
        break;
      default:
        break;
    }
  }, [
    activeFile,
    prompt,
    runEditorAction,
    saveAllFiles,
    saveFile,
    setSidebarPanel,
    sidebarPanel,
    t,
    toggleTerminal,
  ]);

  const commandPaletteItems = [
    { label: t('editor.commandPalette'), shortcut: 'F1', action: 'commandPalette' },
    { label: t('editor.save'), shortcut: 'Ctrl+S', action: 'save' },
    { label: t('editor.saveAll'), shortcut: 'Ctrl+Shift+S', action: 'saveAll' },
    { label: t('editor.findInFile'), shortcut: 'Ctrl+F', action: 'find' },
    { label: t('editor.replace'), shortcut: 'Ctrl+H', action: 'replace' },
    { label: t('editor.formatDocument'), shortcut: 'Shift+Alt+F', action: 'formatDocument' },
    { label: t('editor.commentLine'), shortcut: 'Ctrl+/', action: 'commentLine' },
    { label: t('editor.goToLine'), shortcut: 'Ctrl+G', action: 'goToLine' },
    { label: t('editor.toggleWordWrap'), shortcut: 'Alt+Z', action: 'toggleWordWrap' },
    { label: t('editor.toggleMinimap'), action: 'toggleMinimap' },
    { label: t('editor.toggleTerminal'), shortcut: 'Ctrl+`', action: 'toggleTerminal' },
    { label: t('editor.toggleSidebar'), shortcut: 'Ctrl+B', action: 'toggleSidebar' },
    { label: t('editor.zoomIn'), shortcut: 'Ctrl+=', action: 'zoomIn' },
    { label: t('editor.zoomOut'), shortcut: 'Ctrl+-', action: 'zoomOut' },
  ];

  const filteredCommands = commandPaletteItems.filter(item =>
    item.label.toLowerCase().includes(commandQuery.trim().toLowerCase())
  );

  const executePaletteCommand = (action) => {
    setCommandPaletteOpen(false);
    setCommandQuery('');
    handleEditorCommand(action);
  };

  const isSidebarVisible = sidebarPanel === 'explorer';

  return (
    <div className="ide-layout">
      <EditorHeader
        monacoRef={editorRef}
        onOpenFindReplace={setFindPanelMode}
        editorOptions={editorOptions}
        onEditorCommand={handleEditorCommand}
      />
      <div className="ide-body" style={{ position: 'relative' }}>
        <ActivityBar />
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
            {isSidebarVisible && (
              <>
                <div className="ide-sidebar" style={{ width: sidebarWidth }}>
                  <FileTree />
                </div>
                <div
                  className={`ide-sidebar-resize ${resizingSidebar ? 'active' : ''}`}
                  onMouseDown={handleSidebarDragStart}
                />
              </>
            )}
            <div className="ide-main">
              <EditorTabs />
              <div className="ide-editor-area">
                {selectedExtensionId ? (
                  <ExtensionDetailsView />
                ) : (
                  <>
                    {findPanelMode && (
                  <EditorFindReplacePanel
                    editorRef={editorRef}
                    mode={findPanelMode}
                    onClose={() => setFindPanelMode(null)}
                  />
                    )}
                    <MonacoEditorWrapper
                      editorRef={editorRef}
                      onOpenFindReplace={setFindPanelMode}
                      editorOptions={editorOptions}
                      onEditorCommand={handleEditorCommand}
                      onCursorPositionChange={setCursorPosition}
                    />
                  </>
                )}
              </div>
              <TerminalPanel />
              <EditorStatusBar
                cursorPosition={cursorPosition}
                editorOptions={editorOptions}
                onEditorCommand={handleEditorCommand}
              />
            </div>
          </div>
        </div>

        {/* Render windows */}
        {windows.map((win) => (
          <Window key={win.id} win={win} />
        ))}

        {commandPaletteOpen && (
          <div className="ide-command-overlay" onMouseDown={() => setCommandPaletteOpen(false)}>
            <div className="ide-command-palette" onMouseDown={e => e.stopPropagation()}>
              <input
                className="ide-command-input"
                autoFocus
                value={commandQuery}
                onChange={e => setCommandQuery(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Escape') setCommandPaletteOpen(false);
                  if (e.key === 'Enter' && filteredCommands[0]) {
                    executePaletteCommand(filteredCommands[0].action);
                  }
                }}
                placeholder={t('editor.commandPlaceholder')}
              />
              <div className="ide-command-list">
                {filteredCommands.map(item => (
                  <button
                    key={item.action}
                    className="ide-command-item"
                    onClick={() => executePaletteCommand(item.action)}
                  >
                    <span>{item.label}</span>
                    {item.shortcut && <span>{item.shortcut}</span>}
                  </button>
                ))}
                {filteredCommands.length === 0 && (
                  <div className="ide-command-empty">{t('editor.noCommands')}</div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
