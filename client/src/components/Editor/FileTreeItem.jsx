import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditorStore } from '../../stores/editorStore';
import { useDialog } from '../Dialog/DialogContext';

function getFileIcon(name) {
  const ext = name.split('.').pop().toLowerCase();
  const iconColors = {
    js: '#f0db4f', jsx: '#61dafb', ts: '#3178c6', tsx: '#3178c6',
    py: '#3776ab', rb: '#cc342d', go: '#00add8', rs: '#dea584',
    html: '#e34c26', css: '#1572b6', scss: '#cd6799', less: '#1d365d',
    json: '#a8b9cc', md: '#083fa1', yml: '#cb171e', yaml: '#cb171e',
    xml: '#f26522', sql: '#e38c00', sh: '#89e051', bash: '#89e051',
    java: '#b07219', php: '#777bb4', swift: '#fa7343', kt: '#a97bff',
    c: '#555555', cpp: '#f34b7d', h: '#555555', hpp: '#f34b7d',
    txt: '#999', log: '#999', env: '#ecd53f', gitignore: '#f14e32',
    lock: '#999', toml: '#9c4121', ini: '#999',
    dockerfile: '#384d54', makefile: '#427819',
    svg: '#ffb13b', png: '#a4c639', jpg: '#a4c639', gif: '#a4c639',
  };
  const color = iconColors[ext] || 'var(--text-tertiary)';
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  );
}

const FolderIcon = ({ open }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill={open ? 'var(--accent-primary)' : 'none'}
    stroke={open ? 'var(--accent-primary)' : 'currentColor'} strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" style={{ opacity: open ? 0.7 : 1 }}>
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
  </svg>
);

export default function FileTreeItem({ node, depth, parentPath }) {
  const { t } = useTranslation();
  const { confirm, prompt } = useDialog();
  const [expanded, setExpanded] = useState(depth < 1);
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

  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const renameRef = useRef(null);
  const { openFile, deleteItem, renameItem, createFile, createFolder, activeFile, treeExpansion } = useEditorStore();

  useEffect(() => {
    if (treeExpansion.counter > 0) {
      setExpanded(treeExpansion.expanded);
    }
  }, [treeExpansion]);

  const currentPath = parentPath ? `${parentPath}/${node.name}` : node.name;
  const isDir = node.type === 'directory';
  const isActive = activeFile === currentPath;

  const handleClick = () => {
    if (isDir) {
      setExpanded(!expanded);
    } else {
      openFile(currentPath, node.name);
    }
  };

  const handleContextMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY });
  };

  const closeContextMenu = () => setContextMenu(null);

  const handleRename = () => {
    closeContextMenu();
    setRenameValue(node.name);
    setRenaming(true);
    setTimeout(() => renameRef.current?.focus(), 50);
  };

  const handleRenameSubmit = () => {
    if (renameValue && renameValue !== node.name) {
      const newPath = parentPath ? `${parentPath}/${renameValue}` : renameValue;
      renameItem(currentPath, newPath);
    }
    setRenaming(false);
  };

  const handleDelete = async () => {
    closeContextMenu();
    const ok = await confirm(t('editor.deleteConfirm', { name: node.name }));
    if (ok) {
      deleteItem(currentPath, isDir);
    }
  };

  const handleNewFile = async () => {
    closeContextMenu();
    const name = await prompt(t('editor.fileName'));
    if (name) {
      const path = isDir ? `${currentPath}/${name}` : (parentPath ? `${parentPath}/${name}` : name);
      createFile(path);
    }
  };

  const handleNewFolder = async () => {
    closeContextMenu();
    const name = await prompt(t('editor.folderName'));
    if (name) {
      const path = isDir ? `${currentPath}/${name}` : (parentPath ? `${parentPath}/${name}` : name);
      createFolder(path);
    }
  };

  const handleDragStart = (e) => {
    e.stopPropagation();
    e.dataTransfer.setData('text/plain', currentPath);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e) => {
    if (isDir) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      e.currentTarget.classList.add('drag-over');
    }
  };

  const handleDragLeave = (e) => {
    if (isDir) {
      e.currentTarget.classList.remove('drag-over');
    }
  };

  const handleDrop = (e) => {
    if (isDir) {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.classList.remove('drag-over');
      const oldPath = e.dataTransfer.getData('text/plain');
      if (oldPath && oldPath !== currentPath && !currentPath.startsWith(oldPath + '/')) {
        const fileName = oldPath.split('/').pop();
        const newPath = `${currentPath}/${fileName}`;
        renameItem(oldPath, newPath);
      }
    }
  };

  return (
    <>
      <div
        className={`ide-tree-item ${!isDir ? 'file' : ''} ${isActive ? 'active' : ''}`}
        style={{ paddingLeft: depth * 16 + 8 }}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        draggable
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {isDir && (
          <svg
            className={`ide-tree-arrow ${expanded ? 'expanded' : ''}`}
            width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
        )}
        {!isDir && <span className="ide-tree-arrow-spacer" />}

        {isDir ? <FolderIcon open={expanded} /> : getFileIcon(node.name)}

        {renaming ? (
          <input
            ref={renameRef}
            className="ide-tree-rename-input"
            value={renameValue}
            onChange={e => setRenameValue(e.target.value)}
            onBlur={handleRenameSubmit}
            onKeyDown={e => {
              if (e.key === 'Enter') handleRenameSubmit();
              if (e.key === 'Escape') setRenaming(false);
            }}
            onClick={e => e.stopPropagation()}
          />
        ) : (
          <span className="ide-tree-item-name">{node.name}</span>
        )}
      </div>

      {isDir && expanded && node.children?.map((child, i) => (
        <FileTreeItem key={child.name + i} node={child} depth={depth + 1} parentPath={currentPath} />
      ))}

      {contextMenu && (
        <>
          <div className="ide-context-overlay" onClick={closeContextMenu} />
          <div className="ide-context-menu" ref={contextMenuRef} style={{ top: contextMenu.y, left: contextMenu.x }}>
            <button onClick={handleNewFile}>{t('editor.newFile')}</button>
            <button onClick={handleNewFolder}>{t('editor.newFolder')}</button>
            <div className="ide-context-separator" />
            <button onClick={handleRename}>{t('editor.rename')}</button>
            <button onClick={handleDelete} className="danger">{t('editor.delete')}</button>
          </div>
        </>
      )}
    </>
  );
}
