import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditorStore } from '../../stores/editorStore';

const LANGUAGE_LABELS = {
  c: 'C',
  cpp: 'C++',
  css: 'CSS',
  dockerfile: 'Dockerfile',
  go: 'Go',
  html: 'HTML',
  java: 'Java',
  javascript: 'JavaScript',
  json: 'JSON',
  kotlin: 'Kotlin',
  markdown: 'Markdown',
  php: 'PHP',
  plaintext: 'Plain Text',
  python: 'Python',
  ruby: 'Ruby',
  rust: 'Rust',
  scss: 'SCSS',
  shell: 'Shell',
  sql: 'SQL',
  swift: 'Swift',
  toml: 'TOML',
  typescript: 'TypeScript',
  xml: 'XML',
  yaml: 'YAML',
};

export default function EditorStatusBar({ cursorPosition, editorOptions, onEditorCommand }) {
  const { t } = useTranslation();
  const { openFiles, activeFile, project, terminalVisible } = useEditorStore();
  const activeFileData = openFiles.find(file => file.path === activeFile);

  const fileStats = useMemo(() => {
    if (!activeFileData) {
      return {
        language: t('editor.noFileSelected'),
        lineEnding: 'LF',
        encoding: 'UTF-8',
        lines: 0,
        chars: 0,
      };
    }

    const content = activeFileData.content || '';
    return {
      language: LANGUAGE_LABELS[activeFileData.language] || activeFileData.language || t('editor.noFileSelected'),
      lineEnding: content.includes('\r\n') ? 'CRLF' : 'LF',
      encoding: 'UTF-8',
      lines: content.length === 0 ? 1 : content.split(/\r\n|\r|\n/).length,
      chars: content.length,
    };
  }, [activeFileData, t]);

  return (
    <div className="ide-status-bar">
      <div className="ide-status-left">
        <span className="ide-status-item strong">{project?.name || 'WIDE'}</span>
        {activeFileData?.isDirty && <span className="ide-status-item dirty">{t('editor.unsaved')}</span>}
        {!activeFileData?.isDirty && activeFileData && <span className="ide-status-item">{t('editor.saved')}</span>}
      </div>
      <div className="ide-status-right">
        <button className="ide-status-item button" onClick={() => onEditorCommand?.('goToLine')}>
          {t('editor.lineColumn', {
            line: cursorPosition?.lineNumber || 1,
            column: cursorPosition?.column || 1,
          })}
        </button>
        <span className="ide-status-item">{t('editor.fileStats', { lines: fileStats.lines, chars: fileStats.chars })}</span>
        <button className="ide-status-item button" onClick={() => onEditorCommand?.('toggleWordWrap')}>
          {editorOptions?.wordWrap === 'on' ? t('editor.wordWrapOn') : t('editor.wordWrapOff')}
        </button>
        <span className="ide-status-item">Spaces: 2</span>
        <span className="ide-status-item">{fileStats.encoding}</span>
        <span className="ide-status-item">{fileStats.lineEnding}</span>
        <span className="ide-status-item">{fileStats.language}</span>
        <button className="ide-status-item button" onClick={() => onEditorCommand?.('toggleTerminal')}>
          {terminalVisible ? t('editor.terminalVisible') : t('editor.terminalHidden')}
        </button>
      </div>
    </div>
  );
}
