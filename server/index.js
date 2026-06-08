/**
 * WIDE (WEB IDE) — Express API server entry point.
 *
 * Loads environment variables, configures middleware, mounts route modules,
 * serves the built React frontend, and starts listening on the configured port.
 * Integrates Socket.IO for real-time terminal and file-system events.
 */

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const http = require('http');
const fsSync = require('fs');
const { Server: SocketIO } = require('socket.io');
const jwt = require('jsonwebtoken');
const { spawn } = require('child_process');
const fs = require('fs/promises');
const prisma = require('./db');

const { JWT_SECRET } = require('./middleware/auth');

const app = express();
const server = http.createServer(app);

// ── Socket.IO ───────────────────────────────────────────────────────────────

const io = new SocketIO(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

app.set('io', io);

io.use((socket, next) => {
  const token = socket.handshake.auth?.token || socket.handshake.query?.token;
  if (!token) return next(new Error('Authentication required'));
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    socket.user = decoded;
    next();
  } catch {
    next(new Error('Invalid token'));
  }
});

io.on('connection', (socket) => {
  socket.join(`user:${socket.user.id}`);
});

// ── Middleware ───────────────────────────────────────────────────────────────

app.use(cors({ credentials: true }));
app.use(express.json({ limit: '10mb' }));

// ── API Routes ──────────────────────────────────────────────────────────────

app.use('/api/status', require('./routes/status'));
app.use('/api/init', require('./routes/init'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/groups', require('./routes/groups'));
app.use('/api/roles', require('./routes/roles'));
app.use('/api/projects', require('./routes/projects'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/editor', require('./routes/editor'));
app.use('/api/filesystem', require('./routes/filesystem'));

// ── Static files (built React app) ─────────────────────────────────────────

app.use(express.static(path.join(__dirname, 'public')));

// SPA fallback — any non-API route serves index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const pty = require('node-pty');

// ── Terminal Socket.IO namespace ────────────────────────────────────────────

function decodeHashedId(hashedId) {
  try { return parseInt(Buffer.from(hashedId, 'hex').toString(), 10); }
  catch { return NaN; }
}

function safePath(p) {
  if (!p) return null;
  const normalized = path.normalize(p).replace(/\\/g, '/');
  if (normalized.startsWith('/') || normalized.startsWith('..') || normalized.includes('/../')) return null;
  return normalized;
}

function shellQuote(value) {
  return '\'' + String(value).replace(/'/g, "'\\''") + '\'';
}

function terminalWorkspaceName(email) {
  const localPart = String(email || 'user').split('@')[0] || 'user';
  return localPart.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function terminalWorkspaceId(projectId, userId, email) {
  return `${projectId}_${userId}_${terminalWorkspaceName(email)}`;
}

function terminalShellInit(workspaceName) {
  return [
    'export TERM=xterm-256color',
    'export COLORTERM=truecolor',
    'export FORCE_COLOR=3',
    'export npm_config_update_notifier=false',
    `export PS1=${shellQuote(`${workspaceName} $ `)}`,
    'stty sane 2>/dev/null || true',
  ].join('\n') + '\n';
}

const GEMINI_UI_DEFAULTS = {
  hideBanner: true,
  hideTips: true,
  hideContextSummary: true,
  hideFooter: true,
  showLineNumbers: false,
  showUserIdentity: false,
  useBackgroundColor: false,
  compactToolOutput: true,
  showShortcutsHint: false,
};

const GEMINI_SETTINGS_INIT_SCRIPT = `
node -e "const fs=require('fs'); const p=process.argv[1]; const defaults=${JSON.stringify(GEMINI_UI_DEFAULTS)}; let s={}; try { if (fs.existsSync(p)) s=JSON.parse(fs.readFileSync(p,'utf8')); } catch {} s.tools=s.tools||{}; s.tools.shell=s.tools.shell||{}; s.tools.shell.enableInteractiveShell=false; s.ui={...(s.ui||{}), ...defaults}; fs.writeFileSync(p, JSON.stringify(s,null,2)+'\\\\n');" "$1"
`.trim();

function collaborationDisplayName(user) {
  return user?.displayName || String(user?.email || 'user').split('@')[0] || 'user';
}

async function resolveSocketProject(hashedId, user) {
  const projectId = decodeHashedId(hashedId);
  if (isNaN(projectId)) return null;

  const project = await prisma.project.findFirst({
    where: { id: projectId, companyId: user.companyId },
  });
  if (!project) return null;

  if (user.role !== 'admin' && project.createdById !== user.id) {
    const isMember = await prisma.projectMember.findFirst({
      where: { projectId: project.id, userId: user.id },
    });
    if (!isMember) return null;
  }

  return {
    project,
    useDocker: !!project.containerName,
    // For local folder imports use the stored absolute path
    localDir: project.type === 'local' && project.localPath
      ? project.localPath
      : path.join(__dirname, 'projects', String(project.id)),
  };
}

async function readProjectFile(ctx, filePath) {
  if (ctx.useDocker) {
    const { stdout } = await require('util').promisify(require('child_process').exec)(
      `docker exec ${shellQuote(ctx.project.containerName)} cat ${shellQuote(`/workspace/${filePath}`)}`,
      { maxBuffer: 10 * 1024 * 1024 }
    );
    return stdout;
  }
  const abs = path.join(ctx.localDir, filePath);
  if (!abs.startsWith(ctx.localDir)) throw new Error('Invalid path');
  return fs.readFile(abs, 'utf-8');
}

async function writeProjectFile(ctx, filePath, content) {
  if (ctx.useDocker) {
    await new Promise((resolve, reject) => {
      const child = spawn('docker', [
        'exec', '-i', ctx.project.containerName,
        'sh', '-c', `mkdir -p ${shellQuote(path.posix.dirname(`/workspace/${filePath}`))} && cat > ${shellQuote(`/workspace/${filePath}`)}`
      ]);
      child.stdin.write(content);
      child.stdin.end();
      child.on('close', code => code === 0 ? resolve() : reject(new Error(`exit ${code}`)));
      child.on('error', reject);
    });
    return;
  }
  const abs = path.join(ctx.localDir, filePath);
  if (!abs.startsWith(ctx.localDir)) throw new Error('Invalid path');
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, content, 'utf-8');
}

async function hydrateSocketUser(decoded) {
  const user = await prisma.user.findUnique({
    where: { id: decoded.id },
    select: { id: true, email: true, displayName: true, role: true, companyId: true },
  });
  return user || decoded;
}

async function authenticateSocket(socket, next) {
  const token = socket.handshake.auth?.token || socket.handshake.query?.token;
  if (!token) return next(new Error('Authentication required'));
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    socket.user = await hydrateSocketUser(decoded);
    next();
  } catch {
    next(new Error('Invalid token'));
  }
}

// ── Collaboration Socket.IO namespace ─────────────────────────────────────

const collaborationNs = io.of('/collaboration');
const projectPresence = new Map();
const projectFiles = new Map();

function projectRoom(hashedId) {
  return `project:${hashedId}`;
}

function fileStateKey(hashedId, filePath) {
  return `${hashedId}:${filePath}`;
}

function serializePresence(hashedId) {
  return Array.from(projectPresence.get(hashedId)?.values() || []).map(session => ({
    socketId: session.socketId,
    user: session.user,
    activeFile: session.activeFile,
    cursor: session.cursor,
    pointer: session.pointer,
    pointerPixel: session.pointerPixel,
    selection: session.selection,
    lastSeenAt: session.lastSeenAt,
  }));
}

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
  return [...changes]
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

function transformChangesThroughHistory(changes, history) {
  return history.reduce((nextChanges, item) => {
    const committedChanges = [...item.changes].sort((a, b) => a.rangeOffset - b.rangeOffset);
    return nextChanges.map(change =>
      committedChanges.reduce(transformChangeThroughChange, change)
    );
  }, changes);
}

async function getCollaborativeFileState(hashedId, filePath, ctx) {
  const key = fileStateKey(hashedId, filePath);
  let state = projectFiles.get(key);
  if (!state) {
    state = {
      revision: 0,
      content: await readProjectFile(ctx, filePath),
      history: [],
      saveTimer: null,
      updatedAt: Date.now(),
    };
    projectFiles.set(key, state);
  }
  return state;
}

function scheduleCollaborativePersist(ctx, filePath, state) {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => {
    writeProjectFile(ctx, filePath, state.content).catch(err => {
      console.error('collaborative persist error:', err.message);
    });
  }, 650);
}

collaborationNs.use(authenticateSocket);

collaborationNs.on('connection', (socket) => {
  let joinedHashedId = null;

  socket.on('project:join', async ({ hashedId }) => {
    const ctx = await resolveSocketProject(hashedId, socket.user);
    if (!ctx) {
      socket.emit('project:access-denied', { hashedId });
      return;
    }

    joinedHashedId = hashedId;
    socket.join(projectRoom(hashedId));

    if (!projectPresence.has(hashedId)) projectPresence.set(hashedId, new Map());
    projectPresence.get(hashedId).set(socket.id, {
      socketId: socket.id,
      user: {
        id: socket.user.id,
        email: socket.user.email,
        displayName: collaborationDisplayName(socket.user),
      },
      activeFile: null,
      cursor: null,
      pointer: null,
      pointerPixel: null,
      selection: null,
      lastSeenAt: Date.now(),
    });

    collaborationNs.to(projectRoom(hashedId)).emit('presence:update', {
      collaborators: serializePresence(hashedId),
    });
  });

  socket.on('file:open', async ({ hashedId, path: filePath }) => {
    if (hashedId !== joinedHashedId) return;
    const safeFilePath = safePath(filePath);
    if (!safeFilePath) return;
    const ctx = await resolveSocketProject(hashedId, socket.user);
    if (!ctx) return;
    try {
      const state = await getCollaborativeFileState(hashedId, safeFilePath, ctx);
      socket.emit('file:snapshot', { path: safeFilePath, content: state.content, revision: state.revision });
    } catch {
      return;
    }
  });

  socket.on('file:update', async ({ hashedId, path: filePath, content = '' }) => {
    if (hashedId !== joinedHashedId) return;
    const safeFilePath = safePath(filePath);
    if (!safeFilePath) return;
    const ctx = await resolveSocketProject(hashedId, socket.user);
    if (!ctx) return;

    try {
      const state = await getCollaborativeFileState(hashedId, safeFilePath, ctx);
      const previousRevision = state.revision;
      const next = { ...state, revision: previousRevision + 1, content, updatedAt: Date.now() };
      await writeProjectFile(ctx, safeFilePath, content);
      next.history = [...(state.history || []), {
        revision: next.revision,
        changes: [{ rangeOffset: 0, rangeLength: state.content.length, text: content }],
        authorSocketId: socket.id,
      }].slice(-2000);
      projectFiles.set(fileStateKey(hashedId, safeFilePath), next);
      socket.to(projectRoom(hashedId)).emit('file:updated', {
        path: safeFilePath,
        content,
        revision: next.revision,
        updatedBy: socket.user.id,
      });
      socket.emit('file:saved', { path: safeFilePath, revision: next.revision });
    } catch (err) {
      socket.emit('file:error', { path: safeFilePath, error: err.message });
    }
  });

  socket.on('file:operation', async ({ hashedId, path: filePath, baseRevision = 0, changes }) => {
    if (hashedId !== joinedHashedId) return;
    const safeFilePath = safePath(filePath);
    if (!safeFilePath) return;
    const ctx = await resolveSocketProject(hashedId, socket.user);
    if (!ctx) return;

    try {
      const state = await getCollaborativeFileState(hashedId, safeFilePath, ctx);
      const normalized = normalizeChanges(changes);
      if (normalized.length === 0) return;

      const requestedRevision = Number.isInteger(baseRevision) ? baseRevision : state.revision;
      const missingHistory = state.history.filter(item => item.revision > requestedRevision).reverse();
      const canTransform = requestedRevision >= state.revision - state.history.length;

      if (!canTransform) {
        socket.emit('file:snapshot', {
          path: safeFilePath,
          content: state.content,
          revision: state.revision,
        });
        return;
      }

      const transformedChanges = transformChangesThroughHistory(normalized, missingHistory);
      const nextContent = applyContentChanges(state.content, transformedChanges);
      const nextRevision = state.revision + 1;

      state.content = nextContent;
      state.revision = nextRevision;
      state.updatedAt = Date.now();
      state.history.push({
        revision: nextRevision,
        changes: transformedChanges,
        authorSocketId: socket.id,
      });
      if (state.history.length > 2000) state.history.splice(0, state.history.length - 2000);

      scheduleCollaborativePersist(ctx, safeFilePath, state);

      socket.to(projectRoom(hashedId)).emit('file:operation', {
        path: safeFilePath,
        changes: transformedChanges,
        revision: nextRevision,
        baseRevision: state.revision - 1,
        updatedBy: socket.user.id,
        authorSocketId: socket.id,
      });

      socket.emit('file:saved', {
        path: safeFilePath,
        revision: nextRevision,
        content: nextContent,
      });
    } catch (err) {
      socket.emit('file:error', { path: safeFilePath, error: err.message });
    }
  });

  socket.on('presence:cursor', ({ hashedId, path: filePath, cursor, pointer, pointerPixel, selection }) => {
    if (hashedId !== joinedHashedId) return;
    const sessions = projectPresence.get(hashedId);
    const session = sessions?.get(socket.id);
    if (!session) return;
    session.activeFile = filePath || null;
    session.cursor = cursor || null;
    session.pointer = pointer || null;
    session.pointerPixel = pointerPixel || null;
    session.selection = selection || null;
    session.lastSeenAt = Date.now();
    socket.to(projectRoom(hashedId)).emit('presence:cursor', {
      socketId: socket.id,
      user: session.user,
      activeFile: session.activeFile,
      cursor: session.cursor,
      pointer: session.pointer,
      pointerPixel: session.pointerPixel,
      selection: session.selection,
      lastSeenAt: session.lastSeenAt,
    });
  });

  socket.on('disconnect', () => {
    if (!joinedHashedId) return;
    const sessions = projectPresence.get(joinedHashedId);
    sessions?.delete(socket.id);
    if (sessions?.size === 0) projectPresence.delete(joinedHashedId);
    collaborationNs.to(projectRoom(joinedHashedId)).emit('presence:update', {
      collaborators: serializePresence(joinedHashedId),
    });
  });
});

const terminalNs = io.of('/terminal');

terminalNs.use(authenticateSocket);

terminalNs.on('connection', (socket) => {
  let shellProcess = null;

  socket.on('terminal:start', async ({ hashedId, cols = 80, rows = 24 }) => {
    if (shellProcess) return;

    const projectId = decodeHashedId(hashedId);
    if (isNaN(projectId)) {
      socket.emit('terminal:output', 'Error: invalid project ID\r\n');
      return;
    }

    try {
      const ctx = await resolveSocketProject(hashedId, socket.user);

      if (!ctx) {
        socket.emit('terminal:output', 'Error: project not found\r\n');
        return;
      }

      const { project, useDocker } = ctx;
      const workspaceName = terminalWorkspaceName(socket.user.email);
      const workspaceId = terminalWorkspaceId(project.id, socket.user.id, socket.user.email);
      const env = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor', FORCE_COLOR: '3', PS1: `${workspaceName} $ ` };

      if (useDocker) {
        await new Promise((resolve, reject) => {
          const init = terminalShellInit(workspaceName);
          const workspaceRoot = `/workspace/.wide-workspaces/${workspaceId}`;
          const child = spawn('docker', [
            'exec', '-i', project.containerName, 'sh', '-c',
            [
              `mkdir -p ${shellQuote(workspaceRoot)} ${shellQuote(`${workspaceRoot}/.gemini`)} ${shellQuote(`${workspaceRoot}/.npm`)}`,
              `cat > ${shellQuote(`${workspaceRoot}/.bashrc`)}`,
              `cp ${shellQuote(`${workspaceRoot}/.bashrc`)} ${shellQuote(`${workspaceRoot}/.profile`)}`,
              `sh -c ${shellQuote(GEMINI_SETTINGS_INIT_SCRIPT)} sh ${shellQuote(`${workspaceRoot}/.gemini/settings.json`)}`
            ].join(' && ')
          ]);
          child.stdin.write(init);
          child.stdin.end();
          child.on('close', code => code === 0 ? resolve() : reject(new Error(`workspace init exit ${code}`)));
          child.on('error', reject);
        });
        shellProcess = pty.spawn('docker', [
          'exec', '-it',
          '-w', '/workspace',
          '-e', `HOME=/workspace/.wide-workspaces/${workspaceId}`,
          '-e', 'TERM=xterm-256color',
          '-e', 'COLORTERM=truecolor',
          '-e', 'FORCE_COLOR=3',
          '-e', `PS1=${workspaceName} $ `,
          project.containerName,
          'sh', '-lc', 'if command -v bash >/dev/null 2>&1; then exec bash -i; else exec sh; fi'
        ], {
          name: 'xterm-256color',
          cols,
          rows,
          cwd: process.cwd(),
          env,
        });
      } else if (project.type === 'local') {
        // LOCAL FOLDER PROJECT — real OS terminal, no WIDE env overrides
        const projectDir = ctx.localDir;

        // Determine the real user shell (default to bash)
        const userShell = process.env.SHELL || '/bin/bash';

        shellProcess = pty.spawn(userShell, ['--login'], {
          name: 'xterm-256color',
          cols,
          rows,
          // cwd = the imported folder itself
          cwd: projectDir,
          // Inherit the full process environment — real HOME, real USER, real PS1
          env: {
            ...process.env,
            TERM: 'xterm-256color',
            COLORTERM: 'truecolor',
            FORCE_COLOR: '3',
            // Useful context variables, don't touch HOME/USER/PS1
            WIDE_PROJECT_ROOT: projectDir,
          },
        });
      } else {
        // REGULAR non-docker project (auto-created local dir) — WIDE-managed workspace
        const projectDir = ctx.localDir;

        if (!fsSync.existsSync(projectDir)) {
          fsSync.mkdirSync(projectDir, { recursive: true });
        }
        const userWorkspace = path.join(projectDir, '.wide-workspaces', workspaceId);
        fsSync.mkdirSync(userWorkspace, { recursive: true });
        fsSync.mkdirSync(path.join(userWorkspace, '.gemini'), { recursive: true });
        fsSync.mkdirSync(path.join(userWorkspace, '.npm'), { recursive: true });
        fsSync.writeFileSync(path.join(userWorkspace, '.bashrc'), terminalShellInit(workspaceName));
        fsSync.writeFileSync(path.join(userWorkspace, '.profile'), terminalShellInit(workspaceName));
        const geminiSettingsPath = path.join(userWorkspace, '.gemini', 'settings.json');
        let geminiSettings = {};
        try {
          if (fsSync.existsSync(geminiSettingsPath)) {
            geminiSettings = JSON.parse(fsSync.readFileSync(geminiSettingsPath, 'utf-8'));
          }
        } catch {}
        geminiSettings.tools = geminiSettings.tools || {};
        geminiSettings.tools.shell = geminiSettings.tools.shell || {};
        geminiSettings.tools.shell.enableInteractiveShell = false;
        geminiSettings.ui = {
          ...(geminiSettings.ui || {}),
          ...GEMINI_UI_DEFAULTS,
        };
        fsSync.writeFileSync(geminiSettingsPath, JSON.stringify(geminiSettings, null, 2) + '\n');
        shellProcess = pty.spawn('/bin/bash', [], {
          name: 'xterm-256color',
          cols,
          rows,
          cwd: projectDir,
          env: { ...env, HOME: userWorkspace, WIDE_PROJECT_ROOT: projectDir, WIDE_USER_WORKSPACE: userWorkspace },
        });
      }

      shellProcess.on('data', (data) => {
        socket.emit('terminal:output', data);
        if (String(data).includes(`${workspaceName} $ `)) {
          socket.emit('terminal:output', '\x1b[?25h');
        }
      });

      shellProcess.on('exit', (code) => {
        socket.emit('terminal:output', `\r\nProcess exited with code ${code}\r\n`);
        shellProcess = null;
      });

    } catch (err) {
      socket.emit('terminal:output', `Error: ${err.message}\r\n`);
    }
  });

  socket.on('terminal:input', (data) => {
    if (shellProcess) {
      shellProcess.write(data);
    }
  });

  socket.on('terminal:resize', ({ cols, rows }) => {
    if (shellProcess && cols && rows) {
      try { shellProcess.resize(cols, rows); } catch {}
    }
  });

  socket.on('disconnect', () => {
    if (shellProcess) {
      try { shellProcess.kill(); } catch {}
      shellProcess = null;
    }
  });
});

// ── Start server ────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3001;
const HOST = process.env.HOST || '0.0.0.0';

server.listen(PORT, HOST, () => {
  console.log(`WIDE server running on http://${HOST}:${PORT}`);
});
