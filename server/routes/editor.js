/**
 * Editor file-system routes.
 *
 * Every endpoint resolves the project by its hashedId (hex-encoded numeric id),
 * then operates either via `docker exec` (when containerName is set) or
 * directly on the local directory fallback.
 */

const express = require('express');
const router = express.Router();
const prisma = require('../db');
const { authMiddleware } = require('../middleware/auth');
const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');
const zlib = require('zlib');
const { exec, spawn } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);

router.use(authMiddleware);

const OPEN_VSX_API = 'https://open-vsx.org/api';

/* ── helpers ─────────────────────────────────────────────────────────── */

function decodeHashedId(hashedId) {
  try {
    return parseInt(Buffer.from(hashedId, 'hex').toString(), 10);
  } catch { return NaN; }
}

/** Prevent path-traversal: must be relative, no '..' segments. */
function safePath(p) {
  if (!p) return null;
  const normalized = path.normalize(p).replace(/\\/g, '/');
  if (normalized.startsWith('/') || normalized.startsWith('..') || normalized.includes('/../')) return null;
  return normalized;
}

function shellQuote(value) {
  return '\'' + String(value).replace(/'/g, "'\\''") + '\'';
}

function safeExtensionId(value) {
  const id = String(value || '').trim();
  return /^[a-zA-Z0-9_-]+[.][a-zA-Z0-9_.-]+$/.test(id) ? id : null;
}

function extensionId(namespace, name) {
  return `${namespace}.${name}`;
}

function sanitizeOpenVsxExtension(item) {
  if (!item) return null;
  const id = extensionId(item.namespace, item.name);
  return {
    id,
    namespace: item.namespace,
    name: item.name,
    version: item.version,
    displayName: item.displayName || item.name,
    description: item.description || '',
    verified: !!item.verified,
    deprecated: !!item.deprecated,
    downloadCount: item.downloadCount || 0,
    averageRating: item.averageRating || 0,
    reviewCount: item.reviewCount || 0,
    timestamp: item.timestamp,
    files: {
      icon: item.files?.icon,
      download: item.files?.download,
      manifest: item.files?.manifest,
      readme: item.files?.readme,
    },
  };
}

function projectDataPath(ctx, ...parts) {
  return path.join(ctx.localDir, '.wide', ...parts);
}

function userExtensionStorageCtx(user) {
  return {
    useDocker: false,
    localDir: path.join(
      __dirname,
      '..',
      'user-data',
      'companies',
      String(user.companyId || 'default'),
      'users',
      String(user.id)
    ),
  };
}

async function ensureProjectDataDir(ctx, ...parts) {
  if (ctx.useDocker) {
    const target = path.posix.join('/workspace/.wide', ...parts);
    await execAsync(`docker exec ${shellQuote(ctx.project.containerName)} mkdir -p ${shellQuote(target)}`);
    return target;
  }
  const target = projectDataPath(ctx, ...parts);
  await fs.mkdir(target, { recursive: true });
  return target;
}

async function readProjectDataFile(ctx, relPath, fallback = null) {
  const cleanPath = safePath(relPath);
  if (!cleanPath) throw new Error('Invalid path');
  try {
    if (ctx.useDocker) {
      const { stdout } = await execAsync(
        `docker exec ${shellQuote(ctx.project.containerName)} cat ${shellQuote(path.posix.join('/workspace/.wide', cleanPath))}`,
        { maxBuffer: 10 * 1024 * 1024 }
      );
      return stdout;
    }
    const abs = projectDataPath(ctx, cleanPath);
    if (!abs.startsWith(projectDataPath(ctx))) throw new Error('Invalid path');
    return await fs.readFile(abs, 'utf-8');
  } catch (err) {
    if (fallback !== null) return fallback;
    throw err;
  }
}

async function readProjectDataBuffer(ctx, relPath, fallback = null) {
  const cleanPath = safePath(relPath);
  if (!cleanPath) throw new Error('Invalid path');
  try {
    if (ctx.useDocker) {
      const { stdout } = await execAsync(
        `docker exec ${shellQuote(ctx.project.containerName)} cat ${shellQuote(path.posix.join('/workspace/.wide', cleanPath))}`,
        { encoding: 'buffer', maxBuffer: 100 * 1024 * 1024 }
      );
      return stdout;
    }
    const abs = projectDataPath(ctx, cleanPath);
    if (!abs.startsWith(projectDataPath(ctx))) throw new Error('Invalid path');
    return await fs.readFile(abs);
  } catch (err) {
    if (fallback !== null) return fallback;
    throw err;
  }
}

async function writeProjectDataFile(ctx, relPath, content) {
  const cleanPath = safePath(relPath);
  if (!cleanPath) throw new Error('Invalid path');
  if (ctx.useDocker) {
    const target = path.posix.join('/workspace/.wide', cleanPath);
    await new Promise((resolve, reject) => {
      const child = spawn('docker', [
        'exec', '-i', ctx.project.containerName,
        'sh', '-c', `mkdir -p ${shellQuote(path.posix.dirname(target))} && cat > ${shellQuote(target)}`
      ]);
      child.stdin.write(content);
      child.stdin.end();
      child.on('close', code => code === 0 ? resolve() : reject(new Error(`exit ${code}`)));
      child.on('error', reject);
    });
    return;
  }
  const abs = projectDataPath(ctx, cleanPath);
  if (!abs.startsWith(projectDataPath(ctx))) throw new Error('Invalid path');
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, content);
}

async function listInstalledExtensions(ctx) {
  const installed = [];

  try {
    await ensureProjectDataDir(ctx, 'extensions');
    let names = [];
    if (ctx.useDocker) {
      const { stdout } = await execAsync(
        `docker exec ${shellQuote(ctx.project.containerName)} sh -c ${shellQuote("find /workspace/.wide/extensions -mindepth 2 -maxdepth 2 -name metadata.json -print 2>/dev/null")}`,
        { maxBuffer: 1024 * 1024 }
      );
      names = stdout.split('\n').filter(Boolean).map(p => p.replace('/workspace/.wide/extensions/', '').replace('/metadata.json', ''));
    } else {
      const base = projectDataPath(ctx, 'extensions');
      const namespaces = await fs.readdir(base, { withFileTypes: true }).catch(() => []);
      for (const ns of namespaces) {
        if (!ns.isDirectory()) continue;
        const extensions = await fs.readdir(path.join(base, ns.name), { withFileTypes: true }).catch(() => []);
        for (const ext of extensions) {
          if (ext.isDirectory()) names.push(`${ns.name}/${ext.name}`);
        }
      }
    }

    for (const name of names) {
      const raw = await readProjectDataFile(ctx, `extensions/${name}/metadata.json`, null);
      if (!raw) continue;
      const meta = JSON.parse(raw);
      let manifest = meta.manifest || null;
      let storedVsix = null;
      if (!manifest) {
        const [namespace, extensionName] = name.split('/');
        storedVsix = await readStoredVsix(ctx, namespace, extensionName, meta.registry?.version || meta.version).catch(() => null);
        manifest = storedVsix ? manifestFromVsixBuffer(storedVsix) : null;
        if (manifest) {
          meta.manifest = manifest;
          meta.supportedContributions = supportedContributionsFromManifest(manifest);
          meta.compatible = meta.supportedContributions.length > 0 || extensionRuntimeInfo(manifest).hasContributions;
          await writeProjectDataFile(ctx, `extensions/${name}/metadata.json`, JSON.stringify(meta, null, 2) + '\n').catch(() => {});
        }
      }
      if (!storedVsix && manifest?.icon) {
        const [namespace, extensionName] = name.split('/');
        storedVsix = await readStoredVsix(ctx, namespace, extensionName, meta.registry?.version || meta.version).catch(() => null);
      }
      const icon = storedVsix ? extensionIconFromVsixBuffer(storedVsix, manifest) : null;
      installed.push({
        ...enrichExtensionIcon(sanitizeOpenVsxExtension(meta.registry || meta), icon),
        source: 'open-vsx',
        installed: true,
        compatible: !!meta.compatible,
        supportedContributions: meta.supportedContributions || [],
        manifest,
        runtime: extensionRuntimeInfo(manifest),
        installedAt: meta.installedAt,
      });
    }
  } catch (err) {
    console.error('list extensions error:', err.message);
  }

  return installed;
}

async function listMergedInstalledExtensions(projectCtx, userCtx) {
  const merged = new Map();
  const userInstalled = await listInstalledExtensions(userCtx);
  const projectInstalled = await listInstalledExtensions(projectCtx);
  for (const extension of projectInstalled) merged.set(extension.id, extension);
  for (const extension of userInstalled) merged.set(extension.id, extension);
  return [...merged.values()];
}

async function readInstalledExtensionMetadataFromAny(projectCtx, userCtx, namespace, name) {
  const userMeta = await readInstalledExtensionMetadata(userCtx, namespace, name);
  if (userMeta) return { meta: userMeta, storageCtx: userCtx };
  const projectMeta = await readInstalledExtensionMetadata(projectCtx, namespace, name);
  if (projectMeta) return { meta: projectMeta, storageCtx: projectCtx };
  return { meta: null, storageCtx: userCtx };
}

async function fetchOpenVsxJson(url) {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Open VSX returned ${response.status}`);
  return response.json();
}

async function fetchOpenVsxJsonOptional(url) {
  try {
    return await fetchOpenVsxJson(url);
  } catch (err) {
    console.warn('Open VSX json fetch warning:', err.message);
    return null;
  }
}

async function fetchOpenVsxBuffer(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Open VSX download returned ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function fetchOpenVsxText(url) {
  try {
    const response = await fetch(url);
    return response.ok ? await response.text() : '';
  } catch (err) {
    console.warn('Open VSX text fetch warning:', err.message);
    return '';
  }
}

function readZipEntry(buffer, entryName) {
  const minEocdSize = 22;
  const maxComment = 0xffff;
  const start = Math.max(0, buffer.length - minEocdSize - maxComment);
  let eocd = -1;
  for (let i = buffer.length - minEocdSize; i >= start; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;

  const centralDirSize = buffer.readUInt32LE(eocd + 12);
  const centralDirOffset = buffer.readUInt32LE(eocd + 16);
  let offset = centralDirOffset;
  const end = centralDirOffset + centralDirSize;

  while (offset < end && buffer.readUInt32LE(offset) === 0x02014b50) {
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const fileNameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const fileName = buffer.slice(offset + 46, offset + 46 + fileNameLength).toString('utf8');

    if (fileName === entryName) {
      if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) return null;
      const localNameLength = buffer.readUInt16LE(localHeaderOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localHeaderOffset + 28);
      const dataOffset = localHeaderOffset + 30 + localNameLength + localExtraLength;
      const compressed = buffer.slice(dataOffset, dataOffset + compressedSize);
      if (method === 0) return compressed;
      if (method === 8) return zlib.inflateRawSync(compressed);
      return null;
    }

    offset += 46 + fileNameLength + extraLength + commentLength;
  }

  return null;
}

function manifestFromVsixBuffer(vsix) {
  const raw = readZipEntry(vsix, 'extension/package.json');
  if (!raw) return null;
  return JSON.parse(raw.toString('utf8'));
}

function mimeTypeForAsset(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.css') return 'text/css';
  if (ext === '.js') return 'text/javascript';
  if (ext === '.html') return 'text/html';
  return 'application/octet-stream';
}

function dataUrlFromZipEntry(vsix, entryName) {
  const raw = readZipEntry(vsix, entryName);
  if (!raw) return null;
  const mime = mimeTypeForAsset(entryName);
  return `data:${mime};base64,${raw.toString('base64')}`;
}

function rewriteVsixHtmlAssets(vsix, html, baseDir) {
  const vscodeApiStub = `
<script>
window.addEventListener('error', function(event) {
  var root = document.getElementById('root') || document.body;
  var box = document.createElement('pre');
  box.style.cssText = 'padding:12px;color:#f48771;background:#1e1e1e;white-space:pre-wrap;font:12px/1.4 monospace;';
  box.textContent = 'Webview error: ' + (event.message || 'Unknown error');
  root.appendChild(box);
});
window.addEventListener('unhandledrejection', function(event) {
  var root = document.getElementById('root') || document.body;
  var box = document.createElement('pre');
  box.style.cssText = 'padding:12px;color:#f48771;background:#1e1e1e;white-space:pre-wrap;font:12px/1.4 monospace;';
  box.textContent = 'Webview promise rejection: ' + ((event.reason && event.reason.message) || String(event.reason || 'Unknown error'));
  root.appendChild(box);
});
window.acquireVsCodeApi = window.acquireVsCodeApi || function() {
  let state = {};
  return {
    getState: function() { return state; },
    setState: function(nextState) { state = nextState || {}; return state; },
    postMessage: function(message) { window.parent.postMessage({ type: 'wide:vscode-webview-message', message: message }, '*'); }
  };
};
</script>`;

  return html
    .replace('</head>', `${vscodeApiStub}</head>`)
    .replace(/\b(src|href)=["']([^"']+)["']/g, (match, attr, value) => {
      if (/^(?:https?:|data:|blob:|#)/i.test(value)) return match;
      const clean = value.replace(/^\.?\//, '');
      const entryName = `${baseDir}/${clean}`.replace(/\/+/g, '/');
      const dataUrl = dataUrlFromZipEntry(vsix, entryName);
      return dataUrl ? `${attr}="${dataUrl}"` : match;
    });
}

function findWebviewHtmlEntry(vsix) {
  const candidates = [
    'extension/webview-ui/build/index.html',
    'extension/dist/webview/index.html',
    'extension/out/webview/index.html',
    'extension/media/index.html',
  ];
  return candidates.find(entry => readZipEntry(vsix, entry));
}

function extensionIconFromVsixBuffer(vsix, manifest) {
  const iconPath = manifest?.icon;
  if (!iconPath) return null;
  return dataUrlFromZipEntry(vsix, `extension/${iconPath.replace(/^[/\\]+/, '')}`);
}

function enrichExtensionIcon(extension, icon) {
  if (!extension || !icon) return extension;
  return {
    ...extension,
    files: {
      ...(extension.files || {}),
      icon,
    },
  };
}

async function manifestFromStoredVsix(ctx, namespace, name, version = '') {
  const extensionPath = `extensions/${namespace}/${name}`;
  const expectedName = version ? `${namespace}.${name}-${version}.vsix` : null;
  if (expectedName) {
    const expected = await readProjectDataBuffer(ctx, `${extensionPath}/${expectedName}`, null);
    if (expected) return manifestFromVsixBuffer(expected);
  }

  if (ctx.useDocker) {
    const { stdout } = await execAsync(
      `docker exec ${shellQuote(ctx.project.containerName)} sh -c ${shellQuote(`find ${shellQuote(path.posix.join('/workspace/.wide', extensionPath))} -maxdepth 1 -name '*.vsix' -print -quit 2>/dev/null`)}`,
      { maxBuffer: 1024 * 1024 }
    );
    const file = stdout.trim();
    if (!file) return null;
    const relative = file.replace('/workspace/.wide/', '');
    const vsix = await readProjectDataBuffer(ctx, relative, null);
    return vsix ? manifestFromVsixBuffer(vsix) : null;
  }

  const abs = projectDataPath(ctx, extensionPath);
  const files = await fs.readdir(abs).catch(() => []);
  const vsixName = files.find(file => file.endsWith('.vsix'));
  if (!vsixName) return null;
  const vsix = await readProjectDataBuffer(ctx, `${extensionPath}/${vsixName}`, null);
  return vsix ? manifestFromVsixBuffer(vsix) : null;
}

async function readStoredVsix(ctx, namespace, name, version = '') {
  const extensionPath = `extensions/${namespace}/${name}`;
  const expectedName = version ? `${namespace}.${name}-${version}.vsix` : null;
  if (expectedName) {
    const expected = await readProjectDataBuffer(ctx, `${extensionPath}/${expectedName}`, null);
    if (expected) return expected;
  }

  if (ctx.useDocker) {
    const { stdout } = await execAsync(
      `docker exec ${shellQuote(ctx.project.containerName)} sh -c ${shellQuote(`find ${shellQuote(path.posix.join('/workspace/.wide', extensionPath))} -maxdepth 1 -name '*.vsix' -print -quit 2>/dev/null`)}`,
      { maxBuffer: 1024 * 1024 }
    );
    const file = stdout.trim();
    if (!file) return null;
    return readProjectDataBuffer(ctx, file.replace('/workspace/.wide/', ''), null);
  }

  const abs = projectDataPath(ctx, extensionPath);
  const files = await fs.readdir(abs).catch(() => []);
  const vsixName = files.find(file => file.endsWith('.vsix'));
  return vsixName ? readProjectDataBuffer(ctx, `${extensionPath}/${vsixName}`, null) : null;
}

function supportedContributionsFromManifest(manifest) {
  const contributions = manifest?.contributes || {};
  const supported = [];
  if (contributions.themes) supported.push('themes');
  if (contributions.snippets) supported.push('snippets');
  if (contributions.languages) supported.push('languages');
  if (contributions.grammars) supported.push('grammars');
  if (contributions.iconThemes) supported.push('iconThemes');
  return supported;
}

function extensionRuntimeInfo(manifest) {
  const contributes = manifest?.contributes || {};
  const viewsContainers = contributes.viewsContainers || {};
  const views = contributes.views || {};
  const commands = contributes.commands || [];
  return {
    entry: manifest?.main || manifest?.browser || null,
    activationEvents: manifest?.activationEvents || [],
    commands,
    viewsContainers,
    views,
    menus: contributes.menus || {},
    configuration: contributes.configuration || null,
    requiresExtensionHost: !!manifest?.main,
    requiresWebview: Object.values(views).flat().some(view => view?.type === 'webview'),
    hasContributions: Boolean(
      commands.length ||
      Object.keys(views).length ||
      Object.keys(viewsContainers).length ||
      contributes.configuration ||
      contributes.themes ||
      contributes.snippets ||
      contributes.languages ||
      contributes.grammars ||
      contributes.iconThemes
    ),
  };
}

async function readInstalledExtensionMetadata(ctx, namespace, name) {
  const raw = await readProjectDataFile(ctx, `extensions/${namespace}/${name}/metadata.json`, null);
  return raw ? JSON.parse(raw) : null;
}

function emitProjectEvent(req, hashedId, event, payload = {}) {
  const io = req.app.get('io');
  if (!io) return;
  io.of('/collaboration').to(`project:${hashedId}`).emit(event, {
    ...payload,
    at: Date.now(),
  });
}

/** Resolve project + detect mode (docker / local). */
async function resolveProject(hashedId, userId, userRole, companyId) {
  const projectId = decodeHashedId(hashedId);
  if (isNaN(projectId)) return null;

  const project = await prisma.project.findFirst({
    where: { id: projectId, companyId },
  });
  if (!project) return null;

  // access check
  if (userRole !== 'admin' && project.createdById !== userId) {
    const isMember = await prisma.projectMember.findFirst({
      where: { projectId: project.id, userId },
    });
    if (!isMember) return null;
  }

  const useDocker = !!project.containerName;
  // For local folder imports, use the stored absolute path; otherwise use the auto-generated one
  const localDir = project.type === 'local' && project.localPath
    ? project.localPath
    : path.join(__dirname, '..', 'projects', String(project.id));

  return { project, useDocker, localDir };
}

/* ── local helpers ───────────────────────────────────────────────────── */

async function buildTreeLocal(dirPath, baseName) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const children = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const sub = await buildTreeLocal(fullPath, entry.name);
      children.push(sub);
    } else {
      children.push({ name: entry.name, type: 'file' });
    }
  }
  // sort: dirs first, then files, alphabetically
  children.sort((a, b) => {
    if (a.type === 'directory' && b.type !== 'directory') return -1;
    if (a.type !== 'directory' && b.type === 'directory') return 1;
    return a.name.localeCompare(b.name);
  });
  return { name: baseName, type: 'directory', children };
}

/* ── docker helpers ──────────────────────────────────────────────────── */

async function buildTreeDocker(containerName) {
  try {
    console.log(`Building tree for container: ${containerName}`);
    // Portable find command for BusyBox/Alpine. Escaping $ for JS template literal.
    const findCmd = `docker exec ${containerName} sh -c "find /workspace -maxdepth 8 -mindepth 1 -not -path '*/.*' -not -path '*/node_modules*' -exec sh -c 'for i; do if [ -d \\\"\\$i\\\" ]; then echo d \\\"\\\${i#/workspace/}\\\"; else echo f \\\"\\\${i#/workspace/}\\\"; fi; done' sh {} +"`;
    
    const { stdout } = await execAsync(findCmd, { maxBuffer: 4 * 1024 * 1024 });
    console.log(`Find output length: ${stdout.length}`);
    
    const root = { name: 'root', type: 'directory', children: [] };
    const dirs = { '': root };

    const lines = stdout.split('\n').filter(l => l.trim());
    for (const line of lines) {
      const type = line[0]; // 'f' or 'd'
      const relPath = line.substring(2);
      if (!relPath) continue;

      const parts = relPath.split('/');
      const name = parts[parts.length - 1];
      const parentPath = parts.slice(0, -1).join('/');

      // ensure parent exists
      let parent = dirs[parentPath];
      if (!parent) {
        // create intermediate dirs
        let cur = '';
        let curNode = root;
        for (const part of parts.slice(0, -1)) {
          cur = cur ? cur + '/' + part : part;
          if (!dirs[cur]) {
            const newDir = { name: part, type: 'directory', children: [] };
            curNode.children.push(newDir);
            dirs[cur] = newDir;
          }
          curNode = dirs[cur];
        }
        parent = curNode;
      }

      if (type === 'd') {
        if (!dirs[relPath]) {
          const dirNode = { name, type: 'directory', children: [] };
          parent.children.push(dirNode);
          dirs[relPath] = dirNode;
        }
      } else {
        parent.children.push({ name, type: 'file' });
      }
    }

    // sort recursively
    const sortTree = (node) => {
      if (node.children) {
        node.children.sort((a, b) => {
          if (a.type === 'directory' && b.type !== 'directory') return -1;
          if (a.type !== 'directory' && b.type === 'directory') return 1;
          return a.name.localeCompare(b.name);
        });
        node.children.forEach(sortTree);
      }
    };
    sortTree(root);
    return root;
  } catch (err) {
    console.error('buildTreeDocker error:', err.message);
    return { name: 'root', type: 'directory', children: [] };
  }
}

/* ═══════════════════════════════════════════════════════════════════════
   REST Endpoints
   ═══════════════════════════════════════════════════════════════════════ */

// ── GET /details ────────────────────────────────────────────────────────
router.get('/:hashedId/details', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });
  return res.json({ project: ctx.project });
});

// ── GET /tree ───────────────────────────────────────────────────────────
router.get('/:hashedId/tree', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  try {
    let tree;
    if (ctx.useDocker) {
      tree = await buildTreeDocker(ctx.project.containerName);
    } else {
      tree = await buildTreeLocal(ctx.localDir, 'root');
    }
    return res.json({ tree });
  } catch (err) {
    console.error('tree error:', err);
    return res.status(500).json({ error: 'Failed to read file tree' });
  }
});

// ── GET /extensions/search ─────────────────────────────────────────────
router.get('/:hashedId/extensions/search', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  const query = String(req.query.q || '').trim();
  if (!query) return res.json({ extensions: [] });

  try {
    const size = Math.max(1, Math.min(25, Number(req.query.size) || 12));
    const url = `${OPEN_VSX_API}/-/search?query=${encodeURIComponent(query)}&size=${size}`;
    const data = await fetchOpenVsxJson(url);
    return res.json({
      totalSize: data.totalSize || 0,
      extensions: (data.extensions || []).map(sanitizeOpenVsxExtension).filter(Boolean),
    });
  } catch (err) {
    console.error('Open VSX search error:', err.message);
    return res.status(502).json({ error: 'Failed to search Open VSX' });
  }
});

// ── GET /extensions/installed ──────────────────────────────────────────
router.get('/:hashedId/extensions/installed', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });
  const extensions = await listMergedInstalledExtensions(ctx, userExtensionStorageCtx(req.user));
  return res.json({ extensions });
});

// ── GET /extensions/:extensionId/details ───────────────────────────────
router.get('/:hashedId/extensions/:extensionId/details', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  const id = safeExtensionId(req.params.extensionId);
  if (!id) return res.status(400).json({ error: 'Invalid extension id' });
  const [namespace, ...rest] = id.split('.');
  const name = rest.join('.');

  try {
    const { meta: localMeta, storageCtx } = await readInstalledExtensionMetadataFromAny(ctx, userExtensionStorageCtx(req.user), namespace, name);
    const details = localMeta?.registry
      ? { ...localMeta.registry, manifest: localMeta.manifest }
      : await fetchOpenVsxJsonOptional(`${OPEN_VSX_API}/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`);
    if (!details) {
      return res.status(404).json({ error: 'Extension details not found' });
    }
    const fetchedManifest = !localMeta && details.files?.manifest
      ? await fetchOpenVsxJsonOptional(details.files.manifest)
      : null;
    const readmeUrl = localMeta?.registry?.files?.readme || details.files?.readme;
    const readme = readmeUrl ? await fetchOpenVsxText(readmeUrl) : '';
    const storedVsix = localMeta
      ? await readStoredVsix(storageCtx, namespace, name, localMeta.registry?.version || details.version).catch(() => null)
      : null;
    const manifest = localMeta?.manifest ||
      details.manifest ||
      fetchedManifest ||
      (storedVsix ? manifestFromVsixBuffer(storedVsix) : null);
    const icon = storedVsix ? extensionIconFromVsixBuffer(storedVsix, manifest) : null;
    return res.json({
      extension: enrichExtensionIcon(sanitizeOpenVsxExtension(localMeta?.registry || details), icon),
      installed: !!localMeta,
      manifest,
      readme,
      supportedContributions: localMeta?.supportedContributions || supportedContributionsFromManifest(manifest),
      runtime: extensionRuntimeInfo(manifest),
      warning: localMeta?.warning || 'WIDE can inspect this extension and enable supported contributions. Extensions that require the VS Code extension host may not run yet.',
    });
  } catch (err) {
    console.error('extension details error:', err.message);
    return res.status(502).json({ error: 'Failed to load extension details' });
  }
});

// ── GET /extensions/:extensionId/webview/:viewId ───────────────────────
router.get('/:hashedId/extensions/:extensionId/webview/:viewId', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  const id = safeExtensionId(req.params.extensionId);
  if (!id) return res.status(400).json({ error: 'Invalid extension id' });
  const [namespace, ...rest] = id.split('.');
  const name = rest.join('.');

  try {
    const { meta: localMeta, storageCtx } = await readInstalledExtensionMetadataFromAny(ctx, userExtensionStorageCtx(req.user), namespace, name);
    if (!localMeta) return res.status(404).json({ error: 'Extension is not installed' });
    const vsix = await readStoredVsix(storageCtx, namespace, name, localMeta.registry?.version || localMeta.version);
    if (!vsix) return res.status(404).json({ error: 'Extension package is not available' });

    const entryName = findWebviewHtmlEntry(vsix);
    if (!entryName) return res.status(404).json({ error: 'Extension webview bundle was not found' });
    const htmlBuffer = readZipEntry(vsix, entryName);
    const html = rewriteVsixHtmlAssets(vsix, htmlBuffer.toString('utf8'), path.posix.dirname(entryName));
    return res.json({ html });
  } catch (err) {
    console.error('extension webview error:', err.message);
    return res.status(500).json({ error: 'Failed to load extension webview' });
  }
});

// ── POST /extensions/install ───────────────────────────────────────────
router.post('/:hashedId/extensions/install', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  const namespace = String(req.body.namespace || '').trim();
  const name = String(req.body.name || '').trim();
  if (!safeExtensionId(extensionId(namespace, name))) {
    return res.status(400).json({ error: 'Invalid extension id' });
  }

  try {
    const details = await fetchOpenVsxJson(`${OPEN_VSX_API}/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`);
    const vsix = details.files?.download
      ? await fetchOpenVsxBuffer(details.files.download)
      : null;
    const manifest = details.files?.manifest
      ? await fetchOpenVsxJsonOptional(details.files.manifest)
      : null;
    const manifestFromVsix = !manifest && vsix
      ? manifestFromVsixBuffer(vsix)
      : null;
    const resolvedManifest = manifest || manifestFromVsix;
    const icon = vsix ? extensionIconFromVsixBuffer(vsix, resolvedManifest) : null;
    const supportedContributions = supportedContributionsFromManifest(resolvedManifest);
    const runtime = extensionRuntimeInfo(resolvedManifest);

    const storageCtx = userExtensionStorageCtx(req.user);
    const installPath = `extensions/${namespace}/${name}`;
    await ensureProjectDataDir(storageCtx, 'extensions', namespace, name);
    const metadata = {
      registry: sanitizeOpenVsxExtension(details),
      manifest: resolvedManifest,
      supportedContributions,
      compatible: supportedContributions.length > 0 || runtime.hasContributions,
      installedAt: new Date().toISOString(),
      warning: 'WIDE stores this VS Code extension and enables only supported contributions. Full VS Code API execution is not guaranteed.',
    };
    await writeProjectDataFile(storageCtx, `${installPath}/metadata.json`, JSON.stringify(metadata, null, 2) + '\n');
    if (vsix) await writeProjectDataFile(storageCtx, `${installPath}/${namespace}.${name}-${details.version}.vsix`, vsix);

    return res.json({ extension: { ...enrichExtensionIcon(metadata.registry, icon), ...metadata, source: 'open-vsx', installed: true } });
  } catch (err) {
    console.error('Open VSX install error:', err.message);
    return res.status(502).json({ error: 'Failed to install extension from Open VSX' });
  }
});

// ── DELETE /extensions/:extensionId ────────────────────────────────────
router.delete('/:hashedId/extensions/:extensionId', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  const id = safeExtensionId(req.params.extensionId);
  if (!id) return res.status(400).json({ error: 'Invalid extension id' });
  const [namespace, ...rest] = id.split('.');
  const name = rest.join('.');

  try {
    const userCtx = userExtensionStorageCtx(req.user);
    const userAbs = projectDataPath(userCtx, 'extensions', namespace, name);
    if (!userAbs.startsWith(projectDataPath(userCtx, 'extensions'))) return res.status(400).json({ error: 'Invalid path' });
    await fs.rm(userAbs, { recursive: true, force: true });

    if (ctx.useDocker) {
      await execAsync(
        `docker exec ${shellQuote(ctx.project.containerName)} rm -rf ${shellQuote(path.posix.join('/workspace/.wide/extensions', namespace, name))}`
      ).catch(() => {});
    } else {
      const projectAbs = projectDataPath(ctx, 'extensions', namespace, name);
      if (projectAbs.startsWith(projectDataPath(ctx, 'extensions'))) {
        await fs.rm(projectAbs, { recursive: true, force: true }).catch(() => {});
      }
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('extension uninstall error:', err.message);
    return res.status(500).json({ error: 'Failed to uninstall extension' });
  }
});

// ── GET /file ───────────────────────────────────────────────────────────
router.get('/:hashedId/file', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  const filePath = safePath(req.query.path);
  if (!filePath) return res.status(400).json({ error: 'Invalid path' });

  try {
    let content;
    if (ctx.useDocker) {
      const { stdout } = await execAsync(
        `docker exec ${ctx.project.containerName} cat '/workspace/${filePath}'`,
        { maxBuffer: 10 * 1024 * 1024 }
      );
      content = stdout;
    } else {
      const abs = path.join(ctx.localDir, filePath);
      // extra safety: must stay inside project dir
      if (!abs.startsWith(ctx.localDir)) return res.status(400).json({ error: 'Invalid path' });
      content = await fs.readFile(abs, 'utf-8');
    }
    return res.json({ content });
  } catch (err) {
    console.error('read file error:', err.message);
    return res.status(404).json({ error: 'File not found' });
  }
});

// ── PUT /file  (save) ───────────────────────────────────────────────────
router.put('/:hashedId/file', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  const filePath = safePath(req.body.path);
  if (!filePath) return res.status(400).json({ error: 'Invalid path' });
  const content = req.body.content ?? '';

  try {
    if (ctx.useDocker) {
      await new Promise((resolve, reject) => {
        const child = spawn('docker', [
          'exec', '-i', ctx.project.containerName,
          'sh', '-c', `cat > '/workspace/${filePath}'`
        ]);
        child.stdin.write(content);
        child.stdin.end();
        child.on('close', code => code === 0 ? resolve() : reject(new Error(`exit ${code}`)));
        child.on('error', reject);
      });
    } else {
      const abs = path.join(ctx.localDir, filePath);
      if (!abs.startsWith(ctx.localDir)) return res.status(400).json({ error: 'Invalid path' });
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, content, 'utf-8');
    }
    emitProjectEvent(req, req.params.hashedId, 'file:reload', { path: filePath, updatedBy: req.user.id });
    emitProjectEvent(req, req.params.hashedId, 'tree:changed', { reason: 'file:saved', path: filePath });
    return res.json({ ok: true });
  } catch (err) {
    console.error('write file error:', err.message);
    return res.status(500).json({ error: 'Failed to save file' });
  }
});

// ── POST /file  (create) ───────────────────────────────────────────────
router.post('/:hashedId/file', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  const filePath = safePath(req.body.path);
  if (!filePath) return res.status(400).json({ error: 'Invalid path' });

  try {
    if (ctx.useDocker) {
      await execAsync(`docker exec ${ctx.project.containerName} sh -c "mkdir -p '/workspace/$(dirname '${filePath}')' && touch '/workspace/${filePath}'"`);
    } else {
      const abs = path.join(ctx.localDir, filePath);
      if (!abs.startsWith(ctx.localDir)) return res.status(400).json({ error: 'Invalid path' });
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, '', 'utf-8');
    }
    emitProjectEvent(req, req.params.hashedId, 'tree:changed', { reason: 'file:created', path: filePath });
    return res.json({ ok: true });
  } catch (err) {
    console.error('create file error:', err.message);
    return res.status(500).json({ error: 'Failed to create file' });
  }
});

// ── DELETE /file ────────────────────────────────────────────────────────
router.delete('/:hashedId/file', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  const filePath = safePath(req.query.path);
  if (!filePath) return res.status(400).json({ error: 'Invalid path' });

  try {
    if (ctx.useDocker) {
      await execAsync(`docker exec ${ctx.project.containerName} rm -f '/workspace/${filePath}'`);
    } else {
      const abs = path.join(ctx.localDir, filePath);
      if (!abs.startsWith(ctx.localDir)) return res.status(400).json({ error: 'Invalid path' });
      await fs.unlink(abs);
    }
    emitProjectEvent(req, req.params.hashedId, 'tree:changed', { reason: 'file:deleted', path: filePath });
    return res.json({ ok: true });
  } catch (err) {
    console.error('delete file error:', err.message);
    return res.status(500).json({ error: 'Failed to delete file' });
  }
});

// ── POST /folder ────────────────────────────────────────────────────────
router.post('/:hashedId/folder', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  const folderPath = safePath(req.body.path);
  if (!folderPath) return res.status(400).json({ error: 'Invalid path' });

  try {
    if (ctx.useDocker) {
      await execAsync(`docker exec ${ctx.project.containerName} mkdir -p '/workspace/${folderPath}'`);
    } else {
      const abs = path.join(ctx.localDir, folderPath);
      if (!abs.startsWith(ctx.localDir)) return res.status(400).json({ error: 'Invalid path' });
      await fs.mkdir(abs, { recursive: true });
    }
    emitProjectEvent(req, req.params.hashedId, 'tree:changed', { reason: 'folder:created', path: folderPath });
    return res.json({ ok: true });
  } catch (err) {
    console.error('create folder error:', err.message);
    return res.status(500).json({ error: 'Failed to create folder' });
  }
});

// ── DELETE /folder ──────────────────────────────────────────────────────
router.delete('/:hashedId/folder', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  const folderPath = safePath(req.query.path);
  if (!folderPath) return res.status(400).json({ error: 'Invalid path' });

  try {
    if (ctx.useDocker) {
      await execAsync(`docker exec ${ctx.project.containerName} rm -rf '/workspace/${folderPath}'`);
    } else {
      const abs = path.join(ctx.localDir, folderPath);
      if (!abs.startsWith(ctx.localDir)) return res.status(400).json({ error: 'Invalid path' });
      await fs.rm(abs, { recursive: true, force: true });
    }
    emitProjectEvent(req, req.params.hashedId, 'tree:changed', { reason: 'folder:deleted', path: folderPath });
    return res.json({ ok: true });
  } catch (err) {
    console.error('delete folder error:', err.message);
    return res.status(500).json({ error: 'Failed to delete folder' });
  }
});

// ── POST /rename ────────────────────────────────────────────────────────
router.post('/:hashedId/rename', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  const oldPath = safePath(req.body.oldPath);
  const newPath = safePath(req.body.newPath);
  if (!oldPath || !newPath) return res.status(400).json({ error: 'Invalid path' });

  try {
    if (ctx.useDocker) {
      await execAsync(`docker exec ${ctx.project.containerName} mv '/workspace/${oldPath}' '/workspace/${newPath}'`);
    } else {
      const absOld = path.join(ctx.localDir, oldPath);
      const absNew = path.join(ctx.localDir, newPath);
      if (!absOld.startsWith(ctx.localDir) || !absNew.startsWith(ctx.localDir))
        return res.status(400).json({ error: 'Invalid path' });
      await fs.mkdir(path.dirname(absNew), { recursive: true });
      await fs.rename(absOld, absNew);
    }
    emitProjectEvent(req, req.params.hashedId, 'tree:changed', { reason: 'renamed', oldPath, newPath });
    return res.json({ ok: true });
  } catch (err) {
    console.error('rename error:', err.message);
    return res.status(500).json({ error: 'Failed to rename' });
  }
});

// ── POST /search ────────────────────────────────────────────────────────
router.post('/:hashedId/search', async (req, res) => {
  const ctx = await resolveProject(req.params.hashedId, req.user.id, req.user.role, req.user.companyId);
  if (!ctx) return res.status(404).json({ error: 'Project not found' });

  const { query, matchCase, regex } = req.body;
  if (!query) return res.status(400).json({ error: 'Query required' });

  try {
    // build grep flags
    const grepFlags = [];
    if (!matchCase) grepFlags.push('-i');
    if (!regex) grepFlags.push('-F');
    grepFlags.push('-rHn');

    const safeQuery = shellQuote(query);

    let stdout = '';
    try {
      const findExcludes = `-not -path '*/.*' -not -path '*/node_modules/*' -not -path '*/package-lock.json' -not -path '*/yarn.lock'`;
      
      if (ctx.useDocker) {
        // Use find + xargs grep for portability (BusyBox)
        const cmd = `docker exec ${ctx.project.containerName} sh -c "find /workspace/ -type f ${findExcludes} -exec grep ${grepFlags.join(' ')} -- ${safeQuery} '{}' + 2>/dev/null" || true`;
        const result = await execAsync(cmd, { maxBuffer: 4 * 1024 * 1024 });
        stdout = result.stdout;
      } else {
        const cmd = `find ${shellQuote(ctx.localDir + '/')} -type f ${findExcludes} -exec grep ${grepFlags.join(' ')} -- ${safeQuery} '{}' + 2>/dev/null || true`;
        const result = await execAsync(cmd, { maxBuffer: 4 * 1024 * 1024 });
        stdout = result.stdout;
      }
    } catch (err) { 
      console.error('grep error:', err.message);
    }

    // parse results
    const results = [];
    const lines = stdout.split('\n').filter(l => l.trim());
    for (const line of lines.slice(0, 200)) { // limit results
      // format: /path/to/file:lineNum:lineContent
      const match = line.match(/^(.+?):(\d+):(.*)$/);
      if (!match) continue;
      let filePath = match[1];
      // normalize path
      if (ctx.useDocker) {
        filePath = filePath.replace(/^\/workspace\//, '');
      } else {
        const base = ctx.localDir.endsWith('/') ? ctx.localDir : ctx.localDir + '/';
        filePath = filePath.replace(base, '');
      }
      results.push({
        file: filePath,
        line: parseInt(match[2], 10),
        text: match[3].substring(0, 200),
      });
    }

    return res.json({ results });
  } catch (err) {
    console.error('search error:', err.message);
    return res.status(500).json({ error: 'Search failed' });
  }
});

module.exports = router;
