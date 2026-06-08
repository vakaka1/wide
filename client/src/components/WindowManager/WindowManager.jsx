import { createContext, useContext, useState, useCallback, useRef } from 'react';

const WindowManagerContext = createContext(null);

let windowIdCounter = 0;
let zIndexCounter = 100;

const DefaultIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><polyline points="13 2 13 9 20 9"></polyline></svg>
);

export function WindowManagerProvider({ children }) {
  const [windows, setWindows] = useState([]);
  const windowsRef = useRef(windows);
  windowsRef.current = windows;

  const openWindow = useCallback((config) => {
    const { id, title, titleKey, icon, component, props, width = 700, height = 500 } = config;

    // If window with this id exists, just focus it
    const existing = windowsRef.current.find((w) => w.id === id);
    if (existing) {
      focusWindow(id);
      // If minimized, restore it
      setWindows((prev) =>
        prev.map((w) =>
          w.id === id ? { ...w, minimized: false, zIndex: ++zIndexCounter } : w
        )
      );
      return;
    }

    // Calculate center position
    const workspace = document.querySelector('.workspace');
    const ww = workspace ? workspace.clientWidth : window.innerWidth;
    const wh = workspace ? workspace.clientHeight : window.innerHeight;
    const x = Math.max(20, (ww - width) / 2 + Math.random() * 40 - 20);
    const y = Math.max(20, (wh - height) / 2 + Math.random() * 40 - 20);

    const newWindow = {
      id: id || `window-${++windowIdCounter}`,
      title,
      titleKey,
      icon: icon || <DefaultIcon />,
      component,
      props: props || {},
      x,
      y,
      width,
      height,
      zIndex: ++zIndexCounter,
      minimized: false,
      maximized: false,
    };

    setWindows((prev) => [...prev, newWindow]);
  }, []);

  const closeWindow = useCallback((id) => {
    setWindows((prev) => prev.filter((w) => w.id !== id));
  }, []);

  const minimizeWindow = useCallback((id) => {
    setWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, minimized: true } : w))
    );
  }, []);

  const maximizeWindow = useCallback((id) => {
    setWindows((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w;
        if (w.maximized) {
          // Restore
          return {
            ...w,
            maximized: false,
            x: w._restoreX ?? w.x,
            y: w._restoreY ?? w.y,
            width: w._restoreW ?? w.width,
            height: w._restoreH ?? w.height,
          };
        } else {
          // Maximize — save current bounds
          return {
            ...w,
            maximized: true,
            _restoreX: w.x,
            _restoreY: w.y,
            _restoreW: w.width,
            _restoreH: w.height,
            x: 0,
            y: 0,
          };
        }
      })
    );
  }, []);

  const focusWindow = useCallback((id) => {
    setWindows((prev) =>
      prev.map((w) =>
        w.id === id ? { ...w, zIndex: ++zIndexCounter, minimized: false } : w
      )
    );
  }, []);

  const updateWindowPosition = useCallback((id, x, y) => {
    setWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, x, y } : w))
    );
  }, []);

  const updateWindowSize = useCallback((id, width, height, x, y) => {
    setWindows((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w;
        const update = { ...w, width: Math.max(600, width), height: Math.max(400, height) };
        if (x !== undefined) update.x = x;
        if (y !== undefined) update.y = y;
        return update;
      })
    );
  }, []);

  const value = {
    windows,
    openWindow,
    closeWindow,
    minimizeWindow,
    maximizeWindow,
    focusWindow,
    updateWindowPosition,
    updateWindowSize,
  };

  return (
    <WindowManagerContext.Provider value={value}>
      {children}
    </WindowManagerContext.Provider>
  );
}

export function useWindowManager() {
  const ctx = useContext(WindowManagerContext);
  if (!ctx) throw new Error('useWindowManager must be used within WindowManagerProvider');
  return ctx;
}
