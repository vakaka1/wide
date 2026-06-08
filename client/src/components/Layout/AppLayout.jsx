import { useState, useEffect } from 'react';
import Header from './Header';
import Sidebar from './Sidebar';
import Taskbar from '../WindowManager/Taskbar';
import Window from '../WindowManager/Window';
import { useWindowManager } from '../WindowManager/WindowManager';

export default function AppLayout({ children }) {
  const { windows } = useWindowManager();
  const [activeNav, setActiveNav] = useState('dashboard');

  // Sync activeNav with open windows
  useEffect(() => {
    if (activeNav !== 'dashboard' && !windows.some(w => w.id === activeNav)) {
      setActiveNav('dashboard');
    }
  }, [windows, activeNav]);

  return (
    <div className="app-layout">
      <Header />
      <div className="app-body">
        <Sidebar activeItem={activeNav} onNavigate={setActiveNav} />
        <div className="workspace">
          <div className="workspace-content">{children}</div>
          {/* Render windows */}
          {windows.map((win) => (
            <Window key={win.id} win={win} />
          ))}
          <Taskbar />
        </div>
      </div>
    </div>
  );
}
