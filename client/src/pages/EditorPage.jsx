import { useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { io as createSocket } from 'socket.io-client';
import { useEditorStore } from '../stores/editorStore';
import { useToast } from '../components/Toast/ToastContext';
import EditorLayout from '../components/Editor/EditorLayout';

export default function EditorPage() {
  const { hashedId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const init = useEditorStore(state => state.init);
  const fetchTree = useEditorStore(state => state.fetchTree);
  const verifyAccess = useEditorStore(state => state.verifyAccess);
  const connectCollaboration = useEditorStore(state => state.connectCollaboration);
  const disconnectCollaboration = useEditorStore(state => state.disconnectCollaboration);
  const redirectingRef = useRef(false);

  // Init store and load tree
  useEffect(() => {
    let cancelled = false;

    const handleAccessDenied = (event) => {
      if (event.detail?.hashedId && event.detail.hashedId !== hashedId) return;
      if (redirectingRef.current) return;
      redirectingRef.current = true;
      toast.error('Access to this project has been revoked');
      navigate('/dashboard', { replace: true });
    };

    const setup = async () => {
      try {
        await init(hashedId);
        if (!cancelled) connectCollaboration(hashedId);
        if (!cancelled) await fetchTree();
      } catch (err) {
        if (!cancelled && (err?.status === 403 || err?.status === 404)) {
          handleAccessDenied({ detail: { hashedId } });
        }
      }
    };

    window.addEventListener('editorAccessDenied', handleAccessDenied);
    setup();

    const accessCheckInterval = setInterval(async () => {
      const hasAccess = await verifyAccess();
      if (hasAccess === false && !cancelled) {
        handleAccessDenied({ detail: { hashedId } });
      }
    }, 3000);

    const token = localStorage.getItem('wide_token');
    const socket = createSocket('/', {
      auth: { token },
      transports: ['websocket'],
    });

    socket.on('project:access-revoked', (payload) => {
      handleAccessDenied({ detail: payload });
    });

    return () => {
      cancelled = true;
      clearInterval(accessCheckInterval);
      disconnectCollaboration();
      socket.disconnect();
      window.removeEventListener('editorAccessDenied', handleAccessDenied);
    };
  }, [hashedId, init, fetchTree, verifyAccess, connectCollaboration, disconnectCollaboration, navigate, toast]);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ctrl+N — new file
      if (e.ctrlKey && e.code === 'KeyN' && !e.shiftKey) {
        e.preventDefault();
        const { createFile } = useEditorStore.getState();
        // We can't easily show a prompt here without useDialog, 
        // but we can at least trigger the action if we had a way.
        // Actually, EditorHeader has the prompt logic.
        // For now, let's just use a window event or similar if possible, 
        // or just accept that we need to implement it here too.
        // Let's see if we can use a custom event.
        window.dispatchEvent(new CustomEvent('wide:newFile'));
      }
      // Ctrl+S  — save
      if (e.ctrlKey && e.code === 'KeyS' && !e.shiftKey) {
        e.preventDefault();
        const af = useEditorStore.getState().activeFile;
        if (af) useEditorStore.getState().saveFile(af);
      }
      // Ctrl+Shift+S — save all
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyS') {
        e.preventDefault();
        useEditorStore.getState().saveAllFiles();
      }
      // Ctrl+B — toggle sidebar
      if (e.ctrlKey && e.code === 'KeyB') {
        e.preventDefault();
        const sp = useEditorStore.getState().sidebarPanel;
        useEditorStore.getState().setSidebarPanel(sp ? null : 'explorer');
      }
      // Ctrl+` — toggle terminal
      if (e.ctrlKey && (e.code === 'Backquote' || e.key === '`')) {
        e.preventDefault();
        useEditorStore.getState().toggleTerminal();
      }
      // Ctrl+W — close tab
      if (e.ctrlKey && e.code === 'KeyW') {
        e.preventDefault();
        const af = useEditorStore.getState().activeFile;
        if (af) useEditorStore.getState().closeFile(af);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return <EditorLayout />;
}
