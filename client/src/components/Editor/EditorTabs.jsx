import { useEditorStore } from '../../stores/editorStore';

export default function EditorTabs() {
  const { openFiles, activeFile, setActiveFile, closeFile } = useEditorStore();

  if (openFiles.length === 0) return null;

  const handleMouseDown = (e, filePath) => {
    if (e.button === 1) {
      e.preventDefault();
      closeFile(filePath);
    }
  };

  return (
    <div className="ide-tabs">
      {openFiles.map(file => (
        <div
          key={file.path}
          className={`ide-tab ${activeFile === file.path ? 'active' : ''}`}
          onClick={() => setActiveFile(file.path)}
          onMouseDown={e => handleMouseDown(e, file.path)}
        >
          <span className="ide-tab-name">{file.name}</span>
          {file.isDirty && <span className="ide-tab-dirty" />}
          <button
            className="ide-tab-close"
            onClick={e => {
              e.stopPropagation();
              closeFile(file.path);
            }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      ))}
    </div>
  );
}
