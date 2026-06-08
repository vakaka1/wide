import { useTranslation } from 'react-i18next';
import { useEditorStore } from '../../stores/editorStore';
import { useDialog } from '../Dialog/DialogContext';
import FileTreeItem from './FileTreeItem';

export default function FileTree() {
  const { t } = useTranslation();
  const { prompt } = useDialog();
  const { fileTree, fetchTree, createFile, createFolder, toggleTreeExpansion, treeExpansion, loading } = useEditorStore();

  const handleNewFile = async () => {
    const name = await prompt(t('editor.fileName'));
    if (name) createFile(name);
  };

  const handleNewFolder = async () => {
    const name = await prompt(t('editor.folderName'));
    if (name) createFolder(name);
  };

  return (
    <div className="ide-file-tree">
      <div className="ide-file-tree-header">
        <span className="ide-file-tree-title">{t('editor.explorer')}</span>
        <div className="ide-file-tree-actions">
          <button className="ide-tree-action-btn" onClick={handleNewFile} title={t('editor.newFile')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="12" y1="18" x2="12" y2="12" />
              <line x1="9" y1="15" x2="15" y2="15" />
            </svg>
          </button>
          <button className="ide-tree-action-btn" onClick={handleNewFolder} title={t('editor.newFolder')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              <line x1="12" y1="11" x2="12" y2="17" />
              <line x1="9" y1="14" x2="15" y2="14" />
            </svg>
          </button>
          <button className="ide-tree-action-btn" onClick={fetchTree} title={t('editor.refresh')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
          </button>
          <button
            className="ide-tree-action-btn"
            onClick={toggleTreeExpansion}
            title={treeExpansion.expanded ? t('editor.collapseAll') : t('editor.expandAll')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {treeExpansion.expanded ? (
                <>
                  <path d="M4 14h7v7" />
                  <path d="M20 10h-7V3" />
                  <path d="M14 10l7-7" />
                  <path d="M10 14l-7 7" />
                </>
              ) : (
                <>
                  <path d="M15 3h6v6" />
                  <path d="M9 21H3v-6" />
                  <path d="M21 3l-7 7" />
                  <path d="M3 21l7-7" />
                </>
              )}
            </svg>
          </button>
        </div>
      </div>
      <div className="ide-file-tree-content">
        {loading ? (
          <div className="ide-tree-status">
            <span className="spinner spinner-sm" />
            <span>{t('common.loading')}</span>
          </div>
        ) : fileTree && fileTree.children && fileTree.children.length > 0 ? (
          fileTree.children.map((node, i) => (
            <FileTreeItem key={node.name + i} node={node} depth={0} parentPath="" />
          ))
        ) : (
          <div className="ide-tree-empty">{t('editor.noFiles')}</div>
        )}
      </div>
    </div>
  );
}
