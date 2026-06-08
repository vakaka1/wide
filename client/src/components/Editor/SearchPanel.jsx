import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditorStore } from '../../stores/editorStore';

export default function SearchPanel() {
  const { t } = useTranslation();
  const { searchFiles, searchResults, searchLoading, searchQuery, openFile } = useEditorStore();
  const [query, setQuery] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [useRegex, setUseRegex] = useState(false);

  const handleSearch = useCallback(() => {
    if (query.trim()) {
      searchFiles(query, matchCase, useRegex);
    }
  }, [query, matchCase, useRegex, searchFiles]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') handleSearch();
  };

  // Group results by file
  const grouped = {};
  (searchResults || []).forEach(r => {
    if (!grouped[r.file]) grouped[r.file] = [];
    grouped[r.file].push(r);
  });

  const handleResultClick = (result) => {
    const fileName = result.file.split('/').pop();
    openFile(result.file, fileName, result.line);
  };

  return (
    <div className="ide-search-panel">
      <div className="ide-search-panel-header">
        <span className="ide-file-tree-title">{t('editor.search')}</span>
      </div>
      <div className="ide-search-input-row">
        <input
          className="ide-search-input"
          placeholder={t('editor.searchPlaceholder')}
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <div className="ide-search-toggles">
          <button
            className={`ide-search-toggle ${matchCase ? 'active' : ''}`}
            onClick={() => setMatchCase(!matchCase)}
            title={t('editor.matchCase')}
          >
            Aa
          </button>
          <button
            className={`ide-search-toggle ${useRegex ? 'active' : ''}`}
            onClick={() => setUseRegex(!useRegex)}
            title={t('editor.regex')}
          >
            .*
          </button>
        </div>
      </div>
      <div className="ide-search-results">
        {searchLoading && (
          <div className="ide-search-status">{t('editor.searching')}</div>
        )}
        {!searchLoading && searchQuery && Object.keys(grouped).length === 0 && (
          <div className="ide-search-status">{t('editor.noResults')}</div>
        )}
        {Object.entries(grouped).map(([file, results]) => (
          <div key={file} className="ide-search-file-group">
            <div className="ide-search-file-name">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
              <span>{file}</span>
              <span className="ide-search-count">{results.length}</span>
            </div>
            {results.map((r, i) => (
              <div
                key={i}
                className="ide-search-result-item"
                onClick={() => handleResultClick(r)}
              >
                <span className="ide-search-line-num">{r.line}</span>
                <span className="ide-search-line-text">{r.text}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
