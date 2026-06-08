import { useWindowManager } from './WindowManager';
import { useTranslation } from 'react-i18next';

export default function Taskbar() {
  const { t } = useTranslation();
  const { windows, focusWindow, minimizeWindow } = useWindowManager();

  if (windows.length === 0) return <div className="taskbar" />;

  const maxZ = Math.max(...windows.map((w) => w.zIndex));

  const handleClick = (win) => {
    if (win.minimized) {
      focusWindow(win.id);
    } else if (win.zIndex === maxZ) {
      minimizeWindow(win.id);
    } else {
      focusWindow(win.id);
    }
  };

  return (
    <div className="taskbar">
      {windows.map((win) => (
        <button
          key={win.id}
          className={`taskbar-item ${!win.minimized && win.zIndex === maxZ ? 'active' : ''}`}
          onClick={() => handleClick(win)}
          title={win.titleKey ? t(win.titleKey) : win.title}
        >
          <span className="taskbar-item-icon">
            {typeof win.icon === 'string' ? win.icon : win.icon}
          </span>
          <span className="taskbar-item-title">
            {win.titleKey ? t(win.titleKey) : win.title}
          </span>
        </button>
      ))}
    </div>
  );
}
