import { useRef, useEffect, useCallback, useState, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import Editor, { useMonaco } from '@monaco-editor/react';
import { useEditorStore } from '../../stores/editorStore';
import { useTheme } from '../../contexts/ThemeContext';
import Logo from '../Logo';

const COLLAB_COLORS = [
  '#0f766e',
  '#2563eb',
  '#c2410c',
  '#9333ea',
  '#be123c',
  '#047857',
  '#7c3aed',
  '#b45309',
];

const THEME_MAP = {
  lavender: {
    base: 'vs',
    colors: {
      'editor.background': '#FAFAFF',
      'editor.foreground': '#4A4458',
      'editor.lineHighlightBackground': '#F0EEFB',
      'editor.selectionBackground': '#D8D3F5',
      'editorCursor.foreground': '#9181E2',
      'editorLineNumber.foreground': '#AAA6B9',
      'editorLineNumber.activeForeground': '#9181E2',
      'editor.inactiveSelectionBackground': '#E6E4F5',
    },
  },
  mint: {
    base: 'vs',
    colors: {
      'editor.background': '#F5FBF9',
      'editor.foreground': '#2D4A41',
      'editor.lineHighlightBackground': '#E3F2ED',
      'editor.selectionBackground': '#C5E6D9',
      'editorCursor.foreground': '#6BD0B3',
      'editorLineNumber.foreground': '#8AA89E',
      'editorLineNumber.activeForeground': '#6BD0B3',
      'editor.inactiveSelectionBackground': '#DAEAE4',
    },
  },
  peach: {
    base: 'vs',
    colors: {
      'editor.background': '#FFFAF7',
      'editor.foreground': '#5C443D',
      'editor.lineHighlightBackground': '#FEEBE2',
      'editor.selectionBackground': '#FFD8C9',
      'editorCursor.foreground': '#FFB399',
      'editorLineNumber.foreground': '#B8A19A',
      'editorLineNumber.activeForeground': '#FFB399',
      'editor.inactiveSelectionBackground': '#F5E2DA',
    },
  },
  ocean: {
    base: 'vs',
    colors: {
      'editor.background': '#F5FAFB',
      'editor.foreground': '#2D4458',
      'editor.lineHighlightBackground': '#E1EFF5',
      'editor.selectionBackground': '#C0DCE8',
      'editorCursor.foreground': '#79B8D1',
      'editorLineNumber.foreground': '#8AACC0',
      'editorLineNumber.activeForeground': '#79B8D1',
      'editor.inactiveSelectionBackground': '#D1E1E9',
    },
  },
  dark: {
    base: 'vs-dark',
    colors: {
      'editor.background': '#1A1C2C',
      'editor.foreground': '#EBEBFF',
      'editor.lineHighlightBackground': '#24273D',
      'editor.selectionBackground': '#383D5C',
      'editorCursor.foreground': '#A799FF',
      'editorLineNumber.foreground': '#7C7F9B',
      'editorLineNumber.activeForeground': '#A799FF',
      'editor.inactiveSelectionBackground': '#2D314D',
    },
  },
};

function colorIndexForCollaborator(value) {
  const source = String(value || 'user');
  let hash = 0;
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash * 31 + source.charCodeAt(i)) >>> 0;
  }
  return hash % COLLAB_COLORS.length;
}

function colorForCollaborator(item) {
  return COLLAB_COLORS[colorIndexForCollaborator(item?.user?.id || item?.user?.email || item?.socketId)];
}

function displayNameForCollaborator(item) {
  return item?.user?.displayName || String(item?.user?.email || 'user').split('@')[0] || 'user';
}

function selectionFromPlainObject(api, selection) {
  if (!api?.Selection || !selection) return null;
  const {
    startLineNumber,
    startColumn,
    endLineNumber,
    endColumn,
    selectionStartLineNumber,
    selectionStartColumn,
    positionLineNumber,
    positionColumn,
  } = selection;

  if (startLineNumber && startColumn && endLineNumber && endColumn) {
    return new api.Selection(startLineNumber, startColumn, endLineNumber, endColumn);
  }

  if (selectionStartLineNumber && selectionStartColumn && positionLineNumber && positionColumn) {
    return new api.Selection(selectionStartLineNumber, selectionStartColumn, positionLineNumber, positionColumn);
  }

  return null;
}

export default function MonacoEditorWrapper({
  editorRef,
  onOpenFindReplace,
  editorOptions,
  onEditorCommand,
  onCursorPositionChange,
}) {
  const { t } = useTranslation();
  const {
    openFiles,
    activeFile,
    updateFileContent,
    project,
    jumpToLine,
    remoteCursors,
    broadcastCursor,
    sendCollaborativeOperation,
  } = useEditorStore();
  const { currentTheme } = useTheme();
  const monaco = useMonaco();
  const internalRef = useRef(null);
  const editorCleanupRef = useRef(null);
  const remoteDecorationIdsRef = useRef([]);
  const pointerFrameRef = useRef(null);
  const lastPresenceSentRef = useRef(0);
  const suppressLocalOperationRef = useRef(false);
  const [contextMenu, setContextMenu] = useState(null);
  const contextMenuRef = useRef(null);

  useLayoutEffect(() => {
    if (!contextMenu || !contextMenuRef.current) return;
    const rect = contextMenuRef.current.getBoundingClientRect();
    const padding = 10;
    const nextX = Math.min(contextMenu.x, window.innerWidth - rect.width - padding);
    const nextY = Math.min(contextMenu.y, window.innerHeight - rect.height - padding);
    
    const clampedX = Math.max(padding, nextX);
    const clampedY = Math.max(padding, nextY);

    if (clampedX !== contextMenu.x || clampedY !== contextMenu.y) {
      setContextMenu(prev => prev ? { ...prev, x: clampedX, y: clampedY } : prev);
    }
  }, [contextMenu]);

  const [remotePointerViews, setRemotePointerViews] = useState([]);

  const activeFileData = openFiles.find(f => f.path === activeFile);

  // Handle jumpToLine
  useEffect(() => {
    if (internalRef.current && jumpToLine && jumpToLine.path === activeFile) {
      const editor = internalRef.current;
      const line = jumpToLine.line;
      editor.revealLineInCenter(line);
      editor.setPosition({ lineNumber: line, column: 1 });
      editor.focus();
      // Clear jumpToLine in store so it doesn't trigger again
      setTimeout(() => useEditorStore.getState().setJumpToLine(null), 50);
    }
  }, [jumpToLine, activeFile]);

  useEffect(() => {
    const editor = internalRef.current;
    if (!editor) {
      onCursorPositionChange?.({ lineNumber: 1, column: 1 });
      return;
    }
    const position = editor.getPosition();
    onCursorPositionChange?.(position || { lineNumber: 1, column: 1 });
  }, [activeFile, onCursorPositionChange]);

  const updateRemotePointerViews = useCallback(() => {
    const editor = internalRef.current;
    if (!editor || !activeFile) {
      setRemotePointerViews([]);
      return;
    }

    const visible = Object.values(remoteCursors)
      .filter(item => item.activeFile === activeFile && item.pointer?.lineNumber)
      .map(item => {
        const domNode = editor.getDomNode();
        const bounds = item.pointerPixel && domNode?.getBoundingClientRect();
        let position = null;
        if (bounds && item.pointerPixel.width && item.pointerPixel.height) {
          position = {
            top: Math.max(0, Math.min(bounds.height, (item.pointerPixel.y / item.pointerPixel.height) * bounds.height)),
            left: Math.max(0, Math.min(bounds.width, (item.pointerPixel.x / item.pointerPixel.width) * bounds.width)),
          };
        } else {
          position = editor.getScrolledVisiblePosition({
            lineNumber: item.pointer.lineNumber,
            column: item.pointer.column || 1,
          });
        }
        if (!position) return null;
        return {
          socketId: item.socketId,
          user: item.user,
          color: colorForCollaborator(item),
          top: position.top,
          left: position.left,
        };
      })
      .filter(Boolean);

    setRemotePointerViews(visible);
  }, [activeFile, remoteCursors]);

  useEffect(() => {
    updateRemotePointerViews();
  }, [updateRemotePointerViews]);

  const updateRemoteDecorations = useCallback(() => {
    const editor = internalRef.current;
    const api = monaco;
    if (!editor || !api || !activeFile) return;

    const decorations = Object.values(remoteCursors)
      .filter(item => item.activeFile === activeFile)
      .flatMap(item => {
        const colorIndex = colorIndexForCollaborator(item?.user?.id || item?.user?.email || item?.socketId);
        const selection = selectionFromPlainObject(api, item.selection);
        const cursorPosition = item.cursor?.lineNumber && item.cursor?.column
          ? new api.Range(item.cursor.lineNumber, item.cursor.column, item.cursor.lineNumber, item.cursor.column)
          : null;
        const nextDecorations = [];

        if (selection && !selection.isEmpty()) {
          nextDecorations.push({
            range: selection,
            options: {
              className: `ide-remote-selection ide-remote-selection-${colorIndex}`,
              stickiness: api.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
            },
          });
        }

        if (cursorPosition) {
          nextDecorations.push({
            range: cursorPosition,
            options: {
              className: `ide-remote-caret ide-remote-caret-${colorIndex}`,
              afterContentClassName: `ide-remote-caret-label ide-remote-caret-label-${colorIndex}`,
              stickiness: api.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
            },
          });
        }

        return nextDecorations;
      });

    remoteDecorationIdsRef.current = editor.deltaDecorations(remoteDecorationIdsRef.current, decorations);
  }, [activeFile, monaco, remoteCursors]);

  useEffect(() => {
    updateRemoteDecorations();
  }, [updateRemoteDecorations]);

  // Define custom themes when monaco loads
  useEffect(() => {
    if (!monaco) return;
    Object.entries(THEME_MAP).forEach(([name, config]) => {
      monaco.editor.defineTheme(`wide-${name}`, {
        base: config.base,
        inherit: true,
        rules: [],
        colors: config.colors,
      });
    });
    monaco.editor.setTheme(`wide-${currentTheme}`);
  }, [monaco, currentTheme]);

  const handleMount = useCallback((editor, monacoApi) => {
    editorCleanupRef.current?.();
    internalRef.current = editor;
    if (editorRef) editorRef.current = editor;

    const api = monacoApi || monaco;
    if (!api?.KeyMod || !api?.KeyCode) return;

    // Ctrl+S save
    editor.addCommand(api.KeyMod.CtrlCmd | api.KeyCode.KeyS, () => {
      const path = useEditorStore.getState().activeFile;
      if (path) useEditorStore.getState().saveFile(path);
    });

    editor.addCommand(api.KeyMod.CtrlCmd | api.KeyCode.KeyF, () => {
      onOpenFindReplace?.('find');
    });

    editor.addCommand(api.KeyMod.CtrlCmd | api.KeyCode.KeyH, () => {
      onOpenFindReplace?.('replace');
    });

    editor.addCommand(api.KeyMod.CtrlCmd | api.KeyMod.Shift | api.KeyCode.KeyP, () => {
      onEditorCommand?.('commandPalette');
    });

    editor.addCommand(api.KeyCode.F1, () => {
      onEditorCommand?.('commandPalette');
    });

    editor.addCommand(api.KeyMod.CtrlCmd | api.KeyCode.KeyG, () => {
      onEditorCommand?.('goToLine');
    });

    editor.addCommand(api.KeyMod.Alt | api.KeyCode.KeyZ, () => {
      onEditorCommand?.('toggleWordWrap');
    });

    const sendPresence = (payload) => {
      const now = Date.now();
      if (now - lastPresenceSentRef.current < 33) return;
      lastPresenceSentRef.current = now;
      broadcastCursor(payload);
    };

    const cursorDisposable = editor.onDidChangeCursorPosition((event) => {
      onCursorPositionChange?.(event.position);
      sendPresence({ cursor: event.position, pointer: event.position, selection: editor.getSelection() });
    });

    const selectionDisposable = editor.onDidChangeCursorSelection((event) => {
      const position = editor.getPosition() || {
        lineNumber: event.selection.positionLineNumber || event.selection.endLineNumber,
        column: event.selection.positionColumn || event.selection.endColumn,
      };
      sendPresence({ cursor: position, pointer: position, selection: event.selection });
    });

    const contentDisposable = editor.onDidChangeModelContent((event) => {
      if (suppressLocalOperationRef.current) return;
      const path = useEditorStore.getState().activeFile;
      if (!path) return;
      useEditorStore.getState().sendCollaborativeOperation(path, event.changes);
    });

    const scheduleRemoteRender = () => {
      if (pointerFrameRef.current) return;
      pointerFrameRef.current = requestAnimationFrame(() => {
        pointerFrameRef.current = null;
        updateRemotePointerViews();
        updateRemoteDecorations();
      });
    };

    const scrollDisposable = editor.onDidScrollChange(scheduleRemoteRender);
    const layoutDisposable = editor.onDidLayoutChange(scheduleRemoteRender);

    const domNode = editor.getDomNode();
    const handleContextMenu = (event) => {
      event.preventDefault();
      editor.focus();
      setContextMenu({ x: event.clientX, y: event.clientY });
    };
    const handleMouseMove = (event) => {
      const target = editor.getTargetAtClientPoint(event.clientX, event.clientY);
      const bounds = domNode?.getBoundingClientRect();
      if (target?.position) {
        sendPresence({
          pointer: target.position,
          pointerPixel: bounds ? {
            x: event.clientX - bounds.left,
            y: event.clientY - bounds.top,
            width: bounds.width,
            height: bounds.height,
          } : null,
          cursor: editor.getPosition() || target.position,
          selection: editor.getSelection(),
        });
      }
    };
    domNode?.addEventListener('contextmenu', handleContextMenu);
    domNode?.addEventListener('mousemove', handleMouseMove);

    editorCleanupRef.current = () => {
      cursorDisposable.dispose();
      selectionDisposable.dispose();
      contentDisposable.dispose();
      scrollDisposable.dispose();
      layoutDisposable.dispose();
      domNode?.removeEventListener('contextmenu', handleContextMenu);
      domNode?.removeEventListener('mousemove', handleMouseMove);
    };
  }, [
    monaco,
    editorRef,
    onOpenFindReplace,
    onEditorCommand,
    onCursorPositionChange,
    broadcastCursor,
    sendCollaborativeOperation,
    updateRemoteDecorations,
    updateRemotePointerViews,
  ]);

  useEffect(() => {
    const handleRemoteOperation = (event) => {
      const editor = internalRef.current;
      const model = editor?.getModel();
      const detail = event.detail;
      if (!editor || !model || detail?.path !== activeFile) return;

      const edits = [...(detail.changes || [])]
        .sort((a, b) => b.rangeOffset - a.rangeOffset)
        .map(change => ({
          range: {
            startLineNumber: model.getPositionAt(change.rangeOffset).lineNumber,
            startColumn: model.getPositionAt(change.rangeOffset).column,
            endLineNumber: model.getPositionAt(change.rangeOffset + change.rangeLength).lineNumber,
            endColumn: model.getPositionAt(change.rangeOffset + change.rangeLength).column,
          },
          text: change.text,
          forceMoveMarkers: true,
        }));

      suppressLocalOperationRef.current = true;
      try {
        editor.executeEdits('remote-collaboration', edits);
      } finally {
        suppressLocalOperationRef.current = false;
      }
      updateRemotePointerViews();
      updateRemoteDecorations();
    };

    window.addEventListener('wideRemoteOperation', handleRemoteOperation);
    return () => window.removeEventListener('wideRemoteOperation', handleRemoteOperation);
  }, [activeFile, updateRemoteDecorations, updateRemotePointerViews]);

  useEffect(() => () => {
    if (pointerFrameRef.current) cancelAnimationFrame(pointerFrameRef.current);
    editorCleanupRef.current?.();
    if (internalRef.current) {
      remoteDecorationIdsRef.current = internalRef.current.deltaDecorations(remoteDecorationIdsRef.current, []);
    }
    editorCleanupRef.current = null;
  }, []);

  const handleChange = useCallback((value) => {
    if (activeFile && value !== undefined) {
      updateFileContent(activeFile, value);
    }
  }, [activeFile, updateFileContent]);

  if (!activeFileData) {
    return (
      <div className="ide-welcome">
        <Logo size={80} style={{ marginBottom: 24, opacity: 0.8 }} />
        <h3>{project?.name || t('editor.untitled')}</h3>
        <div className="ide-welcome-shortcuts">
          <div><kbd>Ctrl</kbd>+<kbd>N</kbd> {t('editor.newFile')}</div>
          <div><kbd>Ctrl</kbd>+<kbd>B</kbd> {t('common.view')}</div>
          <div><kbd>Ctrl</kbd>+<kbd>`</kbd> {t('editor.terminal')}</div>
          <div><kbd>Ctrl</kbd>+<kbd>S</kbd> {t('editor.save')}</div>
        </div>
      </div>
    );
  }

  const runContextCommand = (command) => {
    setContextMenu(null);
    const editor = internalRef.current;
    if (!editor) return;

    if (command.startsWith('editor.action.')) {
      editor.focus();
      editor.trigger('contextMenu', command);
      return;
    }

    onEditorCommand?.(command);
  };

  return (
    <div className="wide-monaco-shell">
      <Editor
        key={activeFile}
        height="100%"
        language={activeFileData.language}
        value={activeFileData.content}
        theme={`wide-${currentTheme}`}
        onChange={handleChange}
        onMount={handleMount}
        options={{
          fontSize: editorOptions?.fontSize || 14,
          fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
          fontLigatures: true,
          minimap: { enabled: !!editorOptions?.minimap },
          lineNumbers: editorOptions?.lineNumbers || 'on',
          wordWrap: editorOptions?.wordWrap || 'off',
          renderWhitespace: editorOptions?.renderWhitespace || 'selection',
          contextmenu: false,
          scrollBeyondLastLine: false,
          automaticLayout: true,
          padding: { top: 12, bottom: 12 },
          smoothScrolling: true,
          cursorSmoothCaretAnimation: 'on',
          renderLineHighlight: 'all',
          bracketPairColorization: { enabled: true },
          tabSize: 2,
        }}
      />
      <div className="ide-remote-pointer-layer" aria-hidden="true">
        {remotePointerViews.map(pointer => (
          <div
            key={pointer.socketId}
            className="ide-remote-pointer"
            style={{
              '--collab-color': pointer.color,
              transform: `translate3d(${pointer.left}px, ${pointer.top}px, 0)`,
            }}
          >
            <svg viewBox="0 0 18 18" width="18" height="18">
              <path d="M2 1l13 8-6 1.1L5.7 16 2 1z" />
            </svg>
            <span>{displayNameForCollaborator(pointer)}</span>
          </div>
        ))}
      </div>
      {contextMenu && (
        <>
          <div className="ide-context-overlay" onMouseDown={() => setContextMenu(null)} />
          <div className="ide-context-menu ide-editor-context-menu" ref={contextMenuRef} style={{ top: contextMenu.y, left: contextMenu.x }}>
            <button onClick={() => runContextCommand('editor.action.clipboardCutAction')}>{t('editor.cut')}</button>
            <button onClick={() => runContextCommand('editor.action.clipboardCopyAction')}>{t('editor.copy')}</button>
            <button onClick={() => runContextCommand('editor.action.clipboardPasteAction')}>{t('editor.paste')}</button>
            <div className="ide-context-separator" />
            <button onClick={() => runContextCommand('find')}>{t('editor.findInFile')}</button>
            <button onClick={() => runContextCommand('replace')}>{t('editor.replace')}</button>
            <button onClick={() => runContextCommand('goToLine')}>{t('editor.goToLine')}</button>
            <div className="ide-context-separator" />
            <button onClick={() => runContextCommand('formatDocument')}>{t('editor.formatDocument')}</button>
            <button onClick={() => runContextCommand('commentLine')}>{t('editor.commentLine')}</button>
            <button onClick={() => runContextCommand('duplicateSelection')}>{t('editor.duplicateSelection')}</button>
            <button onClick={() => runContextCommand('deleteLine')}>{t('editor.deleteLine')}</button>
            <div className="ide-context-separator" />
            <button onClick={() => runContextCommand('renameSymbol')}>{t('editor.renameSymbol')}</button>
            <button onClick={() => runContextCommand('goToDefinition')}>{t('editor.goToDefinition')}</button>
            <button onClick={() => runContextCommand('commandPalette')}>{t('editor.commandPalette')}</button>
          </div>
        </>
      )}
    </div>
  );
}
