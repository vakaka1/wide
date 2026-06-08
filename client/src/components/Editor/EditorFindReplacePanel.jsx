import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export default function EditorFindReplacePanel({ editorRef, mode, onClose }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [replaceValue, setReplaceValue] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const queryRef = useRef(null);

  const editor = editorRef.current;
  const model = editor?.getModel();

  const matches = useMemo(() => {
    if (!model || !query) return [];
    try {
      return model.findMatches(query, true, useRegex, matchCase, null, true);
    } catch {
      return [];
    }
  }, [model, query, useRegex, matchCase]);

  useEffect(() => {
    queryRef.current?.focus();
    queryRef.current?.select();
  }, [mode]);

  useEffect(() => {
    setCurrentIndex(0);
  }, [query, matchCase, useRegex]);

  useEffect(() => {
    if (!editor || matches.length === 0) return;
    const match = matches[Math.min(currentIndex, matches.length - 1)];
    editor.setSelection(match.range);
    editor.revealRangeInCenter(match.range);
    editor.focus();
  }, [editor, matches, currentIndex]);

  const goToMatch = (direction) => {
    if (matches.length === 0) return;
    setCurrentIndex(index => (index + direction + matches.length) % matches.length);
  };

  const replaceCurrent = () => {
    if (!editor || matches.length === 0) return;
    const match = matches[Math.min(currentIndex, matches.length - 1)];
    editor.executeEdits('wide-find-replace', [{ range: match.range, text: replaceValue }]);
    editor.focus();
  };

  const replaceAll = () => {
    if (!editor || matches.length === 0) return;
    const edits = matches.map(match => ({ range: match.range, text: replaceValue }));
    editor.executeEdits('wide-find-replace-all', edits.reverse());
    editor.focus();
  };

  const handleQueryKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      goToMatch(event.shiftKey ? -1 : 1);
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

  const regexValid = !useRegex || (() => {
    try {
      new RegExp(query);
      return true;
    } catch {
      return false;
    }
  })();

  const matchCount = regexValid ? matches.length : 0;
  const matchLabel = query ? `${matchCount ? currentIndex + 1 : 0}/${matchCount}` : '0/0';

  return (
    <div className="ide-find-panel">
      <div className="ide-find-row">
        <div className="ide-find-input-wrap">
          <input
            ref={queryRef}
            className="ide-find-input"
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={handleQueryKeyDown}
            placeholder={t('editor.findInFile')}
            aria-label={t('editor.findInFile')}
          />
          <span className={`ide-find-count ${!regexValid ? 'error' : ''}`}>{regexValid ? matchLabel : t('editor.invalidRegex')}</span>
        </div>
        <button className="ide-find-icon-btn" type="button" onClick={() => goToMatch(-1)} title={t('editor.previousMatch')} disabled={!matchCount}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="18 15 12 9 6 15" /></svg>
        </button>
        <button className="ide-find-icon-btn" type="button" onClick={() => goToMatch(1)} title={t('editor.nextMatch')} disabled={!matchCount}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
        </button>
        <button className={`ide-find-toggle ${matchCase ? 'active' : ''}`} type="button" onClick={() => setMatchCase(value => !value)} title={t('editor.matchCase')}>Aa</button>
        <button className={`ide-find-toggle ${useRegex ? 'active' : ''}`} type="button" onClick={() => setUseRegex(value => !value)} title={t('editor.regex')}>.*</button>
        <button className="ide-find-icon-btn" type="button" onClick={onClose} title={t('common.close')}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
        </button>
      </div>

      {mode === 'replace' && (
        <div className="ide-find-row replace">
          <input
            className="ide-find-input"
            value={replaceValue}
            onChange={event => setReplaceValue(event.target.value)}
            onKeyDown={event => event.key === 'Escape' && onClose()}
            placeholder={t('editor.replaceWith')}
            aria-label={t('editor.replaceWith')}
          />
          <button className="ide-find-action" type="button" onClick={replaceCurrent} disabled={!matchCount}>{t('editor.replace')}</button>
          <button className="ide-find-action" type="button" onClick={replaceAll} disabled={!matchCount}>{t('editor.replaceAll')}</button>
        </div>
      )}
    </div>
  );
}
