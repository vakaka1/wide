import { useRef, useCallback, useEffect } from 'react';
import { useWindowManager } from './WindowManager';
import { useTranslation } from 'react-i18next';

export default function Window({ win }) {
  const { t } = useTranslation();
  const {
    closeWindow,
    minimizeWindow,
    maximizeWindow,
    focusWindow,
    updateWindowPosition,
    updateWindowSize,
    windows,
  } = useWindowManager();

  const windowRef = useRef(null);
  const dragState = useRef(null);
  const resizeState = useRef(null);

  // Determine if this window is the topmost (focused)
  const maxZ = Math.max(...windows.map((w) => w.zIndex));
  const isFocused = win.zIndex === maxZ;

  // ----- Dragging -----
  const handleDragStart = useCallback(
    (e) => {
      if (win.maximized) return;
      e.preventDefault();
      focusWindow(win.id);
      dragState.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: win.x,
        origY: win.y,
      };
      document.addEventListener('mousemove', handleDragMove);
      document.addEventListener('mouseup', handleDragEnd);
    },
    [win.id, win.x, win.y, win.maximized, focusWindow]
  );

  const handleDragMove = useCallback(
    (e) => {
      if (!dragState.current) return;
      const dx = e.clientX - dragState.current.startX;
      const dy = e.clientY - dragState.current.startY;
      updateWindowPosition(
        win.id,
        dragState.current.origX + dx,
        dragState.current.origY + dy
      );
    },
    [win.id, updateWindowPosition]
  );

  const handleDragEnd = useCallback(() => {
    dragState.current = null;
    document.removeEventListener('mousemove', handleDragMove);
    document.removeEventListener('mouseup', handleDragEnd);
  }, [handleDragMove]);

  // ----- Resizing -----
  const handleResizeStart = useCallback(
    (direction) => (e) => {
      if (win.maximized) return;
      e.preventDefault();
      e.stopPropagation();
      focusWindow(win.id);
      resizeState.current = {
        direction,
        startX: e.clientX,
        startY: e.clientY,
        origX: win.x,
        origY: win.y,
        origW: win.width,
        origH: win.height,
      };
      document.addEventListener('mousemove', handleResizeMove);
      document.addEventListener('mouseup', handleResizeEnd);
    },
    [win.id, win.x, win.y, win.width, win.height, win.maximized, focusWindow]
  );

  const handleResizeMove = useCallback(
    (e) => {
      if (!resizeState.current) return;
      const { direction, startX, startY, origX, origY, origW, origH } = resizeState.current;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      let newW = origW;
      let newH = origH;
      let newX = origX;
      let newY = origY;

      if (direction.includes('e')) newW = origW + dx;
      if (direction.includes('w')) {
        newW = origW - dx;
        newX = origX + dx;
      }
      if (direction.includes('s')) newH = origH + dy;
      if (direction.includes('n')) {
        newH = origH - dy;
        newY = origY + dy;
      }

      // Enforce minimums
      if (newW < 600) {
        if (direction.includes('w')) newX = origX + origW - 600;
        newW = 600;
      }
      if (newH < 400) {
        if (direction.includes('n')) newY = origY + origH - 400;
        newH = 400;
      }

      updateWindowSize(win.id, newW, newH, newX, newY);
    },
    [win.id, updateWindowSize]
  );

  const handleResizeEnd = useCallback(() => {
    resizeState.current = null;
    document.removeEventListener('mousemove', handleResizeMove);
    document.removeEventListener('mouseup', handleResizeEnd);
  }, [handleResizeMove]);

  // Cleanup
  useEffect(() => {
    return () => {
      document.removeEventListener('mousemove', handleDragMove);
      document.removeEventListener('mouseup', handleDragEnd);
      document.removeEventListener('mousemove', handleResizeMove);
      document.removeEventListener('mouseup', handleResizeEnd);
    };
  }, [handleDragMove, handleDragEnd, handleResizeMove, handleResizeEnd]);

  // Double-click title bar to toggle maximize
  const handleTitleDoubleClick = useCallback(() => {
    maximizeWindow(win.id);
  }, [win.id, maximizeWindow]);

  if (win.minimized) return null;

  const workspace = document.querySelector('.workspace');
  const wsW = workspace ? workspace.clientWidth : window.innerWidth;
  const wsH = workspace ? workspace.clientHeight - 40 : window.innerHeight;

  const style = win.maximized
    ? {
        left: 0,
        top: 0,
        width: wsW,
        height: wsH,
        zIndex: win.zIndex,
      }
    : {
        left: win.x,
        top: win.y,
        width: win.width,
        height: win.height,
        zIndex: win.zIndex,
      };

  const Component = win.component;

  return (
    <div
      ref={windowRef}
      className={`window ${isFocused ? 'focused' : ''} ${win.maximized ? 'maximized' : ''}`}
      style={style}
      onMouseDown={() => focusWindow(win.id)}
    >
      {/* Resize handles (only when not maximized) */}
      {!win.maximized && (
        <>
          <div className="window-resize-handle n" onMouseDown={handleResizeStart('n')} />
          <div className="window-resize-handle s" onMouseDown={handleResizeStart('s')} />
          <div className="window-resize-handle e" onMouseDown={handleResizeStart('e')} />
          <div className="window-resize-handle w" onMouseDown={handleResizeStart('w')} />
          <div className="window-resize-handle ne" onMouseDown={handleResizeStart('ne')} />
          <div className="window-resize-handle nw" onMouseDown={handleResizeStart('nw')} />
          <div className="window-resize-handle se" onMouseDown={handleResizeStart('se')} />
          <div className="window-resize-handle sw" onMouseDown={handleResizeStart('sw')} />
        </>
      )}

      {/* Title bar */}
      <div
        className="window-titlebar"
        onMouseDown={handleDragStart}
        onDoubleClick={handleTitleDoubleClick}
      >
        <div className="window-titlebar-left">
          <span className="window-titlebar-icon">{win.icon}</span>
          <span className="window-titlebar-text">
            {win.titleKey ? t(win.titleKey) : win.title}
          </span>
        </div>
        <div className="window-titlebar-controls">
          <button
            className="window-control-btn minimize"
            onClick={(e) => {
              e.stopPropagation();
              minimizeWindow(win.id);
            }}
            title={t('window.minimize')}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          </button>
          <button
            className="window-control-btn maximize"
            onClick={(e) => {
              e.stopPropagation();
              maximizeWindow(win.id);
            }}
            title={t('window.maximize')}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect></svg>
          </button>
          <button
            className="window-control-btn close"
            onClick={(e) => {
              e.stopPropagation();
              closeWindow(win.id);
            }}
            title={t('window.close')}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="window-body">
        <Component {...win.props} windowId={win.id} />
      </div>
    </div>
  );
}
