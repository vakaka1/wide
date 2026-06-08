import { useTranslation } from 'react-i18next';
import { useEditorStore } from '../../stores/editorStore';

const ExplorerIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
  </svg>
);

export default function ActivityBar() {
  const { t } = useTranslation();
  const { sidebarPanel, setSidebarPanel } = useEditorStore();

  const items = [
    { id: 'explorer', icon: <ExplorerIcon />, title: t('editor.explorer') },
  ];

  return (
    <div className="ide-activity-bar">
      {items.map(item => (
        <button
          key={item.id}
          className={`ide-activity-item ${sidebarPanel === item.id ? 'active' : ''}`}
          onClick={() => setSidebarPanel(item.id)}
          title={item.title}
        >
          {item.icon}
        </button>
      ))}
    </div>
  );
}
