import { create } from 'zustand';
import { io as createSocket } from 'socket.io-client';

const API_BASE = '/api';

function getHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('wide_token');
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

async function request(method, path, body = null) {
  const options = { method, headers: getHeaders() };
  if (body) options.body = JSON.stringify(body);
  const res = await fetch(`${API_BASE}${path}`, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed');
    err.status = res.status;
    throw err;
  }
  return data;
}

function isProjectAccessError(err) {
  return err?.status === 403 || err?.status === 404;
}

function notifyProjectAccessLost(hashedId) {
  window.dispatchEvent(new CustomEvent('editorAccessDenied', { detail: { hashedId } }));
}

function collectTreeFilePaths(node, prefix = '') {
  if (!node?.children) return [];

  return node.children.flatMap(child => {
    const childPath = prefix ? `${prefix}/${child.name}` : child.name;
    if (child.type === 'file') return [childPath];
    return collectTreeFilePaths(child, childPath);
  });
}

const editorSessionKey = (hashedId) => `wide_editor_session_${hashedId}`;
const collabSaveTimers = new Map();
const pendingCollabOperations = new Map();

function normalizeChanges(changes) {
  if (!Array.isArray(changes)) return [];
  return changes
    .map(change => ({
      rangeOffset: Number(change.rangeOffset),
      rangeLength: Number(change.rangeLength),
      text: typeof change.text === 'string' ? change.text : '',
    }))
    .filter(change =>
      Number.isInteger(change.rangeOffset) &&
      Number.isInteger(change.rangeLength) &&
      change.rangeOffset >= 0 &&
      change.rangeLength >= 0
    );
}

function applyContentChanges(content, changes) {
  return [...normalizeChanges(changes)]
    .sort((a, b) => b.rangeOffset - a.rangeOffset)
    .reduce((nextContent, change) => {
      const start = Math.max(0, Math.min(nextContent.length, change.rangeOffset));
      const end = Math.max(start, Math.min(nextContent.length, start + change.rangeLength));
      return nextContent.slice(0, start) + change.text + nextContent.slice(end);
    }, content);
}

function transformPositionThroughChange(position, change, assoc = 'after') {
  const start = change.rangeOffset;
  const end = change.rangeOffset + change.rangeLength;
  const insertedLength = change.text.length;
  const delta = insertedLength - change.rangeLength;

  if (position < start) return position;
  if (position > end) return position + delta;
  if (change.rangeLength === 0) {
    return position + (assoc === 'after' ? insertedLength : 0);
  }
  return start + (assoc === 'after' ? insertedLength : 0);
}

function transformChangeThroughChange(change, committedChange) {
  const start = transformPositionThroughChange(change.rangeOffset, committedChange, 'after');
  const end = transformPositionThroughChange(change.rangeOffset + change.rangeLength, committedChange, 'after');
  return {
    ...change,
    rangeOffset: Math.max(0, start),
    rangeLength: Math.max(0, end - start),
  };
}

function transformChangesThroughPending(changes, pendingOperations) {
  return pendingOperations.reduce((nextChanges, pendingOperation) => {
    const pendingChanges = [...pendingOperation.changes].sort((a, b) => a.rangeOffset - b.rangeOffset);
    return nextChanges.map(change =>
      pendingChanges.reduce(transformChangeThroughChange, change)
    );
  }, changes);
}

function loadEditorSession(hashedId) {
  try {
    const raw = localStorage.getItem(editorSessionKey(hashedId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.openFiles)) return null;
    return {
      openFiles: parsed.openFiles
        .filter(file => file?.path && file?.name)
        .map(file => ({
          path: file.path,
          name: file.name,
          content: typeof file.content === 'string' ? file.content : '',
          isDirty: !!file.isDirty,
          language: file.language || 'plaintext',
        })),
      activeFile: parsed.activeFile || null,
    };
  } catch (err) {
    console.warn('load editor session:', err);
    return null;
  }
}

function saveEditorSession(state) {
  if (!state.hashedId) return;
  try {
    localStorage.setItem(editorSessionKey(state.hashedId), JSON.stringify({
      openFiles: state.openFiles.map(file => ({
        path: file.path,
        name: file.name,
        content: file.content,
        isDirty: file.isDirty,
        language: file.language,
      })),
      activeFile: state.activeFile,
    }));
  } catch (err) {
    console.warn('save editor session:', err);
  }
}

export const useEditorStore = create((set, get) => ({
  // --- state ---
  hashedId: null,
  fileTree: null,
  openFiles: [],        // [{path, name, content, isDirty, language}]
  activeFile: null,      // path string
  sidebarPanel: 'explorer', // 'explorer' | null
  sidebarWidth: 260,
  terminalVisible: true,
  terminalHeight: 250,
  searchQuery: '',
  searchResults: [],
  searchLoading: false,
  selectedExtensionId: null,
  selectedExtensionMode: 'overview',
  selectedExtensionPreview: null,
  loading: true,
  project: null,
  treeExpansion: { counter: 0, expanded: false },
  collaborationSocket: null,
  collaborationSocketId: null,
  collaborationStatus: 'disconnected',
  collaborationError: null,
  collaborators: [],
  remoteCursors: {},
  fileRevisions: {},

  // --- actions ---
  init: async (hashedId) => {
    const savedSession = loadEditorSession(hashedId);
    set({
      hashedId,
      openFiles: savedSession?.openFiles || [],
      activeFile: savedSession?.activeFile || null,
      searchQuery: '',
      searchResults: [],
      selectedExtensionId: null,
      selectedExtensionMode: 'overview',
      selectedExtensionPreview: null,
      jumpToLine: null,
      collaborators: [],
      collaborationStatus: 'disconnected',
      collaborationError: null,
      remoteCursors: {},
      fileRevisions: {},
    });
    try {
      const data = await request('GET', `/editor/${hashedId}/details`);
      set({ project: data.project });
      return data.project;
    } catch (err) {
      console.error('init project:', err);
      if (isProjectAccessError(err)) {
        set({ project: null, fileTree: null, loading: false });
        notifyProjectAccessLost(hashedId);
      }
      throw err;
    }
  },

  verifyAccess: async () => {
    const { hashedId } = get();
    if (!hashedId) return false;
    try {
      const data = await request('GET', `/editor/${hashedId}/details`);
      set({ project: data.project });
      return true;
    } catch (err) {
      console.error('verifyAccess:', err);
      if (isProjectAccessError(err)) {
        set({ project: null, fileTree: null, openFiles: [], activeFile: null, loading: false });
        notifyProjectAccessLost(hashedId);
        return false;
      }
      return null;
    }
  },

  toggleTreeExpansion: () => set(state => ({
    treeExpansion: {
      counter: state.treeExpansion.counter + 1,
      expanded: !state.treeExpansion.expanded,
    },
  })),

  fetchTree: async ({ silent = false } = {}) => {
    const { hashedId } = get();
    if (!hashedId) return;
    try {
      if (!silent) set({ loading: true });
      const data = await request('GET', `/editor/${hashedId}/tree`);
      const existingFilePaths = new Set(collectTreeFilePaths(data.tree));
      set(state => {
        const openFiles = state.openFiles.filter(file => file.isDirty || existingFilePaths.has(file.path));
        const activeFile = openFiles.some(file => file.path === state.activeFile)
          ? state.activeFile
          : openFiles[0]?.path || null;

        return { fileTree: data.tree, openFiles, activeFile, loading: false };
      });
    } catch (err) {
      console.error('fetchTree:', err);
      if (isProjectAccessError(err)) {
        set({ project: null, fileTree: null, openFiles: [], activeFile: null });
        notifyProjectAccessLost(hashedId);
      }
      set({ loading: false });
    }
  },

  openFile: async (filePath, fileName, line = null) => {
    const { hashedId, openFiles } = get();
    // already open?
    const existing = openFiles.find(f => f.path === filePath);
    if (existing) {
      set({ activeFile: filePath });
      if (line) set({ jumpToLine: { path: filePath, line } });
      return;
    }
    try {
      const data = await request('GET', `/editor/${hashedId}/file?path=${encodeURIComponent(filePath)}`);
      const ext = fileName.split('.').pop().toLowerCase();
      const langMap = {
        js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
        py: 'python', rb: 'ruby', go: 'go', rs: 'rust', java: 'java',
        html: 'html', htm: 'html', css: 'css', scss: 'scss', less: 'less',
        json: 'json', xml: 'xml', yaml: 'yaml', yml: 'yaml',
        md: 'markdown', sql: 'sql', sh: 'shell', bash: 'shell',
        c: 'c', cpp: 'cpp', h: 'c', hpp: 'cpp',
        php: 'php', swift: 'swift', kt: 'kotlin',
        dockerfile: 'dockerfile', makefile: 'makefile',
        toml: 'toml', ini: 'ini', env: 'plaintext',
        txt: 'plaintext', log: 'plaintext', gitignore: 'plaintext',
      };
      const language = langMap[ext] || 'plaintext';
      set({
        openFiles: [...openFiles, { path: filePath, name: fileName, content: data.content, isDirty: false, language }],
        activeFile: filePath,
        jumpToLine: line ? { path: filePath, line } : null
      });
      get().collaborationSocket?.emit('file:open', { hashedId, path: filePath });
    } catch (err) {
      console.error('openFile:', err);
    }
  },

  closeFile: (filePath) => {
    const { openFiles, activeFile } = get();
    const newFiles = openFiles.filter(f => f.path !== filePath);
    let newActive = activeFile;
    if (activeFile === filePath) {
      const idx = openFiles.findIndex(f => f.path === filePath);
      newActive = newFiles[Math.min(idx, newFiles.length - 1)]?.path || null;
    }
    set({ openFiles: newFiles, activeFile: newActive });
  },

  setActiveFile: (filePath) => {
    set({ activeFile: filePath });
    const { hashedId, collaborationSocket } = get();
    if (hashedId && filePath) {
      collaborationSocket?.emit('file:open', { hashedId, path: filePath });
    }
  },

  updateFileContent: (filePath, content) => {
    set(state => ({
      openFiles: state.openFiles.map(f =>
        f.path === filePath ? { ...f, content, isDirty: true } : f
      ),
    }));
  },

  scheduleCollaborativeSave: (filePath, content) => {
    const { hashedId, collaborationSocket } = get();
    if (!hashedId || !collaborationSocket?.connected || !filePath) return;
    clearTimeout(collabSaveTimers.get(filePath));
    const timer = setTimeout(() => {
      collaborationSocket.emit('file:update', { hashedId, path: filePath, content });
      collabSaveTimers.delete(filePath);
    }, 450);
    collabSaveTimers.set(filePath, timer);
  },

  applyRemoteFileUpdate: ({ path: filePath, content, revision }) => {
    if (!filePath || typeof content !== 'string') return;
    clearTimeout(collabSaveTimers.get(filePath));
    collabSaveTimers.delete(filePath);
    set(state => {
      const openFile = state.openFiles.find(file => file.path === filePath);
      return {
        openFiles: openFile
          ? state.openFiles.map(file =>
              file.path === filePath ? { ...file, content, isDirty: false } : file
            )
          : state.openFiles,
        fileRevisions: {
          ...state.fileRevisions,
          [filePath]: Math.max(state.fileRevisions[filePath] || 0, revision || 0),
        },
      };
    });
  },

  applyRemoteOperation: ({ path: filePath, changes, revision, authorSocketId }) => {
    const normalized = normalizeChanges(changes);
    if (!filePath || normalized.length === 0) return;
    const transformed = transformChangesThroughPending(
      normalized,
      pendingCollabOperations.get(filePath) || []
    );
    const hasPendingLocalChanges = (pendingCollabOperations.get(filePath) || []).length > 0;
    const isActiveFile = get().activeFile === filePath;
    if (isActiveFile) {
      window.dispatchEvent(new CustomEvent('wideRemoteOperation', {
        detail: { path: filePath, changes: transformed, revision, authorSocketId },
      }));
    }
    set(state => ({
      openFiles: state.openFiles.map(file =>
        file.path === filePath
          ? {
              ...file,
              content: isActiveFile ? file.content : applyContentChanges(file.content, transformed),
              isDirty: hasPendingLocalChanges ? file.isDirty : false,
            }
          : file
      ),
      fileRevisions: {
        ...state.fileRevisions,
        [filePath]: Math.max(state.fileRevisions[filePath] || 0, revision || 0),
      },
    }));
  },

  sendCollaborativeOperation: (filePath, changes) => {
    const { hashedId, collaborationSocket, fileRevisions } = get();
    const normalized = normalizeChanges(changes);
    if (!hashedId || !collaborationSocket?.connected || !filePath || normalized.length === 0) return;
    const pending = pendingCollabOperations.get(filePath) || [];
    pending.push({ changes: normalized });
    pendingCollabOperations.set(filePath, pending);
    collaborationSocket.emit('file:operation', {
      hashedId,
      path: filePath,
      baseRevision: fileRevisions[filePath] || 0,
      changes: normalized,
    });
  },

  reloadOpenFile: async (filePath) => {
    const { hashedId, openFiles } = get();
    const file = openFiles.find(f => f.path === filePath);
    if (!hashedId || !file) return;
    try {
      const data = await request('GET', `/editor/${hashedId}/file?path=${encodeURIComponent(filePath)}`);
      get().applyRemoteFileUpdate({ path: filePath, content: data.content });
    } catch (err) {
      console.error('reloadOpenFile:', err);
    }
  },

  saveFile: async (filePath) => {
    const { hashedId, openFiles } = get();
    const file = openFiles.find(f => f.path === filePath);
    if (!file) return;
    try {
      await request('PUT', `/editor/${hashedId}/file`, { path: filePath, content: file.content });
      get().collaborationSocket?.emit('file:update', { hashedId, path: filePath, content: file.content });
      set(state => ({
        openFiles: state.openFiles.map(f =>
          f.path === filePath ? { ...f, isDirty: false } : f
        ),
      }));
    } catch (err) {
      console.error('saveFile:', err);
    }
  },

  saveAllFiles: async () => {
    const { openFiles, saveFile } = get();
    for (const f of openFiles) {
      if (f.isDirty) await saveFile(f.path);
    }
  },

  createFile: async (filePath) => {
    const { hashedId } = get();
    try {
      await request('POST', `/editor/${hashedId}/file`, { path: filePath });
      await get().fetchTree();
    } catch (err) {
      console.error('createFile:', err);
    }
  },

  createFolder: async (folderPath) => {
    const { hashedId } = get();
    try {
      await request('POST', `/editor/${hashedId}/folder`, { path: folderPath });
      await get().fetchTree();
    } catch (err) {
      console.error('createFolder:', err);
    }
  },

  deleteItem: async (itemPath, isFolder) => {
    const { hashedId } = get();
    try {
      if (isFolder) {
        await request('DELETE', `/editor/${hashedId}/folder?path=${encodeURIComponent(itemPath)}`);
      } else {
        await request('DELETE', `/editor/${hashedId}/file?path=${encodeURIComponent(itemPath)}`);
      }
      // close if open
      const { openFiles } = get();
      const newFiles = openFiles.filter(f => !f.path.startsWith(itemPath));
      set({ openFiles: newFiles });
      if (get().activeFile && get().activeFile.startsWith(itemPath)) {
        set({ activeFile: newFiles[0]?.path || null });
      }
      await get().fetchTree();
    } catch (err) {
      console.error('deleteItem:', err);
    }
  },

  renameItem: async (oldPath, newPath) => {
    const { hashedId } = get();
    try {
      await request('POST', `/editor/${hashedId}/rename`, { oldPath, newPath });
      // update open files paths
      set(state => ({
        openFiles: state.openFiles.map(f => {
          if (f.path === oldPath || f.path.startsWith(oldPath + '/')) {
            const updatedPath = f.path.replace(oldPath, newPath);
            const updatedName = updatedPath.split('/').pop();
            return { ...f, path: updatedPath, name: updatedName };
          }
          return f;
        }),
        activeFile: state.activeFile === oldPath ? newPath :
          (state.activeFile && state.activeFile.startsWith(oldPath + '/') ?
            state.activeFile.replace(oldPath, newPath) : state.activeFile),
      }));
      await get().fetchTree();
    } catch (err) {
      console.error('renameItem:', err);
    }
  },

  searchFiles: async (query, matchCase = false, regex = false) => {
    const { hashedId } = get();
    if (!query.trim()) {
      set({ searchResults: [], searchQuery: '' });
      return;
    }
    set({ searchLoading: true, searchQuery: query });
    try {
      const data = await request('POST', `/editor/${hashedId}/search`, { query, matchCase, regex });
      set({ searchResults: data.results || [], searchLoading: false });
    } catch (err) {
      console.error('searchFiles:', err);
      set({ searchResults: [], searchLoading: false });
    }
  },

  setSidebarPanel: (panel) => set(state => ({
    sidebarPanel: state.sidebarPanel === panel ? null : panel,
  })),

  setSidebarWidth: (width) => set({ sidebarWidth: Math.max(180, Math.min(500, width)) }),
  setJumpToLine: (jumpToLine) => set({ jumpToLine }),
  setSelectedExtension: (extensionId, mode = 'overview', preview = null) => set({
    selectedExtensionId: extensionId,
    selectedExtensionMode: mode,
    selectedExtensionPreview: preview,
  }),
  openExtensionActivity: (extensionId) => set({
    sidebarPanel: `extension:${extensionId}`,
    selectedExtensionId: null,
    selectedExtensionMode: 'overview',
    selectedExtensionPreview: null,
  }),
  closeSelectedExtension: () => set({
    selectedExtensionId: null,
    selectedExtensionMode: 'overview',
    selectedExtensionPreview: null,
  }),

  setTerminalVisible: (v) => set({ terminalVisible: v }),
  toggleTerminal: () => set(state => ({ terminalVisible: !state.terminalVisible })),

  setTerminalHeight: (h) => set({ terminalHeight: Math.max(100, Math.min(window.innerHeight * 0.6, h)) }),

  connectCollaboration: (hashedId) => {
    const existing = get().collaborationSocket;
    if (existing) existing.disconnect();

    const token = localStorage.getItem('wide_token');
    const socket = createSocket('/collaboration', {
      auth: { token },
      transports: ['websocket'],
    });

    socket.on('connect', () => {
      set({ collaborationSocketId: socket.id, collaborationStatus: 'connected', collaborationError: null });
      socket.emit('project:join', { hashedId });
      const { activeFile } = get();
      if (activeFile) socket.emit('file:open', { hashedId, path: activeFile });
    });

    socket.on('connect_error', (err) => {
      set({ collaborationStatus: 'error', collaborationError: err.message });
    });

    socket.on('project:access-denied', () => notifyProjectAccessLost(hashedId));

    socket.on('presence:update', ({ collaborators = [] }) => {
      set({
        collaborators: collaborators.filter(item => item.socketId !== socket.id),
        remoteCursors: Object.fromEntries(
          collaborators
            .filter(item => item.socketId !== socket.id && item.activeFile)
            .map(item => [item.socketId, item])
        ),
      });
    });

    socket.on('presence:cursor', (payload) => {
      if (!payload?.socketId || payload.socketId === socket.id) return;
      set(state => ({
        remoteCursors: {
          ...state.remoteCursors,
          [payload.socketId]: payload,
        },
      }));
    });

    socket.on('file:snapshot', (payload) => {
      pendingCollabOperations.delete(payload?.path);
      get().applyRemoteFileUpdate(payload);
    });

    socket.on('file:updated', (payload) => {
      get().applyRemoteFileUpdate(payload);
    });

    socket.on('file:operation', (payload) => {
      get().applyRemoteOperation(payload);
    });

    socket.on('file:saved', ({ path: filePath, revision, content }) => {
      const pending = pendingCollabOperations.get(filePath) || [];
      pending.shift();
      const hasRemainingPending = pending.length > 0;
      if (hasRemainingPending) pendingCollabOperations.set(filePath, pending);
      else pendingCollabOperations.delete(filePath);
      set(state => ({
        openFiles: state.openFiles.map(file => {
          if (file.path !== filePath) return file;
          return {
            ...file,
            content: !hasRemainingPending && typeof content === 'string' ? content : file.content,
            isDirty: hasRemainingPending ? file.isDirty : false,
          };
        }),
        fileRevisions: { ...state.fileRevisions, [filePath]: revision || state.fileRevisions[filePath] || 0 },
      }));
    });

    socket.on('file:reload', ({ path: filePath }) => {
      get().reloadOpenFile(filePath);
    });

    socket.on('tree:changed', () => {
      get().fetchTree({ silent: true });
    });

    socket.on('disconnect', () => {
      set({ collaborationSocketId: null, collaborationStatus: 'disconnected', collaborators: [], remoteCursors: {} });
    });

    set({ collaborationSocket: socket, collaborationStatus: 'connecting', collaborationError: null });
    return socket;
  },

  disconnectCollaboration: () => {
    collabSaveTimers.forEach(timer => clearTimeout(timer));
    collabSaveTimers.clear();
    pendingCollabOperations.clear();
    const socket = get().collaborationSocket;
    if (socket) socket.disconnect();
    set({
      collaborationSocket: null,
      collaborationSocketId: null,
      collaborationStatus: 'disconnected',
      collaborationError: null,
      collaborators: [],
      remoteCursors: {},
    });
  },

  broadcastCursor: (payload) => {
    const { hashedId, collaborationSocket, activeFile } = get();
    if (!hashedId || !collaborationSocket?.connected || !activeFile) return;
    collaborationSocket.emit('presence:cursor', {
      hashedId,
      path: activeFile,
      ...payload,
    });
  },
}));

useEditorStore.subscribe(saveEditorSession);
