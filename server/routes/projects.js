/**
 * Projects management routes.
 */

const express = require('express');
const router = express.Router();
const prisma = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');
const fs = require('fs/promises');
const path = require('path');
const { exec, spawn } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);
const {
  BASE_ALPINE_PACKAGES,
  EMPTY_PROJECT_IMAGE,
  buildReadmeContent,
  getProjectDockerImage
} = require('../projectEnvironment');

// In-memory store for project creation logs
const creationLogs = new Map();

const addLog = (projectId, message) => {
  if (!creationLogs.has(projectId)) {
    creationLogs.set(projectId, { logs: [] });
  }
  const timestamp = new Date().toISOString().split('T')[1].split('.')[0];
  const formattedLines = message.split('\n').filter(line => line.trim() !== '');
  formattedLines.forEach(line => {
    creationLogs.get(projectId).logs.push(`[${timestamp}] ${line}`);
  });
};

const shellQuote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;

const IMAGE_MIME_TYPES = {
  '.apng': 'image/apng',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

function safePath(value) {
  if (!value) return null;
  const normalized = path.normalize(String(value)).replace(/\\/g, '/');
  if (normalized.startsWith('/') || normalized.startsWith('..') || normalized.includes('/../')) return null;
  return normalized;
}

function imageMimeType(filePath) {
  return IMAGE_MIME_TYPES[path.extname(filePath).toLowerCase()] || null;
}

async function canAccessProject(project, user) {
  if (!project) return false;
  if (user.role === 'admin' || project.createdById === user.id) return true;
  const isMember = await prisma.projectMember.findFirst({
    where: { projectId: project.id, userId: user.id }
  });
  return !!isMember;
}

function projectWorkspaceDir(project) {
  return project.type === 'local' && project.localPath
    ? project.localPath
    : path.join(__dirname, '..', 'projects', String(project.id));
}

const runCommandWithLogs = (projectId, command, args = []) => {
  return new Promise((resolve, reject) => {
    const cmdString = `${command} ${args.join(' ')}`;
    addLog(projectId, `> ${cmdString}`);
    
    // Check if it's a shell command (has pipes, quotes, etc)
    const isShell = args.length === 0 && command.includes(' ');
    
    let child;
    if (isShell) {
      child = spawn(command, { shell: true });
    } else {
      child = spawn(command, args);
    }

    child.stdout.on('data', (data) => {
      addLog(projectId, data.toString());
    });

    child.stderr.on('data', (data) => {
      addLog(projectId, data.toString());
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Command failed with exit code ${code}`));
      }
    });

    child.on('error', (err) => {
      reject(err);
    });
  });
};

router.use(authMiddleware);

// ── GET /api/projects/:id/logs — fetch logs for a project ──────────
router.get('/:id/logs', async (req, res) => {
  const projectId = Number(req.params.id);
  const data = creationLogs.get(projectId);
  return res.json({ logs: data ? data.logs : [] });
});

// ── GET /api/projects — list all projects ──────────────────────────
router.get('/', requirePermission('projects:view'), async (req, res) => {
  try {
    let whereClause = { companyId: req.user.companyId };
    
    // If not admin, only show projects they created or have access to
    if (req.user.role !== 'admin') {
      whereClause.OR = [
        { createdById: req.user.id },
        { members: { some: { userId: req.user.id } } }
      ];
    }

    const projects = await prisma.project.findMany({
      where: whereClause,
      include: {
        creator: { select: { id: true, displayName: true } },
        members: { include: { user: { select: { id: true, displayName: true, email: true } } } }
      },
      orderBy: { createdAt: 'desc' }
    });
    return res.json({ projects });
  } catch (err) {
    console.error('List projects error:', err);
    return res.status(500).json({ error: 'Failed to list projects' });
  }
});

// ── GET /api/projects/:id/content — get project README and file list ──
router.get('/:id/content', async (req, res) => {
  const projectId = Number(req.params.id);
  const project = await prisma.project.findFirst({
    where: { id: projectId, companyId: req.user.companyId }
  });

  if (!project) return res.status(404).json({ error: 'Project not found' });

  // Check access: admin or member
  if (req.user.role !== 'admin' && project.createdById !== req.user.id) {
    const isMember = await prisma.projectMember.findFirst({
      where: { projectId: project.id, userId: req.user.id }
    });
    if (!isMember) return res.status(403).json({ error: 'Access denied' });
  }

  try {
    const hashedId = Buffer.from(String(project.id)).toString('hex');
    let readme = '';
    let files = [];

    const useDocker = !!project.containerName;
    const localDir = project.type === 'local' && project.localPath
      ? project.localPath
      : path.join(__dirname, '..', 'projects', String(project.id));

    if (useDocker) {
      const containerName = `wide_app_${project.id}`;
      try {
        const { stdout } = await execAsync(`docker exec ${containerName} cat README.md`);
        readme = stdout;
      } catch (e) {
        readme = '# No README.md found';
      }
      try {
        const { stdout } = await execAsync(`docker exec ${containerName} find . -maxdepth 3 -not -path '*/.*' -not -path './node_modules*'`);
        files = stdout.split('\n').filter(f => f && f !== '.').map(f => f.replace('./', ''));
      } catch (e) {
        files = [];
      }
    } else {
      try {
        readme = await fs.readFile(path.join(localDir, 'README.md'), 'utf-8');
      } catch (e) {
        readme = '# No README.md found';
      }
      try {
        const walkDir = async (dir, baseDir, depth = 0) => {
          if (depth > 3) return [];
          const entries = await fs.readdir(dir, { withFileTypes: true });
          const result = [];
          for (const entry of entries) {
            if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
            const rel = path.relative(baseDir, path.join(dir, entry.name));
            result.push(rel);
            if (entry.isDirectory()) {
              const sub = await walkDir(path.join(dir, entry.name), baseDir, depth + 1);
              result.push(...sub);
            }
          }
          return result;
        };
        files = await walkDir(localDir, localDir);
      } catch (e) {
        files = [];
      }
    }

    return res.json({ readme, files, hashedId });
  } catch (err) {
    console.error('Get project content error:', err);
    return res.status(500).json({ error: 'Failed to get project content' });
  }
});

// ── GET /api/projects/:id/assets?path=... — read README image assets ──
router.get('/:id/assets', async (req, res) => {
  const projectId = Number(req.params.id);
  const project = await prisma.project.findFirst({
    where: { id: projectId, companyId: req.user.companyId }
  });

  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (!(await canAccessProject(project, req.user))) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const filePath = safePath(req.query.path);
  if (!filePath) return res.status(400).json({ error: 'Invalid path' });

  const mimeType = imageMimeType(filePath);
  if (!mimeType) return res.status(415).json({ error: 'Unsupported asset type' });

  try {
    let buffer;
    if (project.containerName) {
      const { stdout } = await execAsync(
        `docker exec ${shellQuote(project.containerName)} cat ${shellQuote(path.posix.join('/workspace', filePath))}`,
        { encoding: 'buffer', maxBuffer: 25 * 1024 * 1024 }
      );
      buffer = stdout;
    } else {
      const workspaceDir = projectWorkspaceDir(project);
      const abs = path.resolve(workspaceDir, filePath);
      const root = path.resolve(workspaceDir);
      if (abs !== root && !abs.startsWith(root + path.sep)) {
        return res.status(400).json({ error: 'Invalid path' });
      }
      buffer = await fs.readFile(abs);
    }

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(buffer);
  } catch (err) {
    console.error('Read project asset error:', err.message);
    return res.status(404).json({ error: 'Asset not found' });
  }
});

// ── POST /api/projects — create a project and its docker container ──
router.post('/', requirePermission('projects:create'), async (req, res) => {
  const { name, description, type = 'empty', gitUrl, localPath } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Project name is required' });
  }

  if (type === 'git' && !gitUrl) {
    return res.status(400).json({ error: 'Git URL is required for Git projects' });
  }

  if (type === 'local') {
    if (!localPath) {
      return res.status(400).json({ error: 'Local path is required for local folder projects' });
    }
    // Validate path exists and is a directory
    try {
      const stat = await fs.stat(localPath);
      if (!stat.isDirectory()) {
        return res.status(400).json({ error: 'The specified path is not a directory' });
      }
    } catch (e) {
      return res.status(400).json({ error: 'The specified path does not exist or is not accessible' });
    }
  }

  try {
    // For local projects: immediately set running status and store localPath
    if (type === 'local') {
      const project = await prisma.project.create({
        data: {
          name,
          description: description || '',
          type: 'local',
          localPath,
          companyId: req.user.companyId,
          status: 'running',
          createdById: req.user.id
        }
      });
      return res.status(201).json({ project });
    }

    const project = await prisma.project.create({
      data: {
        name,
        description: description || '',
        type,
        gitUrl: type === 'git' ? gitUrl : null,
        companyId: req.user.companyId,
        status: 'creating',
        createdById: req.user.id
      }
    });

    const volumeName = `wide_project_${project.id}`;
    const containerName = `wide_app_${project.id}`;

    // Send immediate response so the UI unblocks
    res.status(201).json({ project: { ...project, status: 'creating' } });

    // Run container setup asynchronously
    (async () => {
      try {
        addLog(project.id, `Starting setup for project ${project.id} (${type})...`);
        console.log(`Setting up Docker environment for project ${project.id} (${type})`);
        
        let hasDocker = true;
        try {
          await execAsync('docker --version');
        } catch (e) {
          hasDocker = false;
        }

        if (!hasDocker) {
          addLog(project.id, 'Warning: Docker not found. Using local directory fallback.');
          console.warn(`Docker not found. Using local directory fallback for project ${project.id}`);
          const projectDir = path.join(__dirname, '..', 'projects', String(project.id));
          addLog(project.id, `Creating directory ${projectDir}...`);
          await fs.mkdir(projectDir, { recursive: true });

          if (type === 'git') {
            addLog(project.id, `Cloning repository ${gitUrl}...`);
            await execAsync(`git clone ${shellQuote(gitUrl)} ${shellQuote(projectDir)}`);
          } else {
            addLog(project.id, 'Creating default README.md...');
            const readmeContent = buildReadmeContent(name, description);
            await fs.writeFile(path.join(projectDir, 'README.md'), readmeContent, 'utf-8');
          }

          addLog(project.id, 'Updating database status to running...');
          await prisma.project.update({
            where: { id: project.id },
            data: { status: 'running' }
          });
          addLog(project.id, 'Project setup complete.');
          return;
        }
        
        // 1. Create the persistent volume
        addLog(project.id, `Creating Docker volume: ${volumeName}...`);
        await runCommandWithLogs(project.id, `docker volume create ${volumeName}`);

        // 2. Initialize content inside the volume based on type
        if (type === 'git') {
          // Clone git repository directly into the volume
          addLog(project.id, `Cloning git repository ${gitUrl} into volume...`);
          await runCommandWithLogs(project.id, `docker run --rm -v ${volumeName}:/workspace alpine/git clone ${shellQuote(gitUrl)} /workspace`);
        } else {
          // Empty or Wide project: Just create a README.md for now
          addLog(project.id, 'Initializing default workspace...');
          const readmeContent = buildReadmeContent(name, description);
          await runCommandWithLogs(
            project.id,
            `docker run --rm -v ${volumeName}:/workspace ${EMPTY_PROJECT_IMAGE} sh -c ${shellQuote(`printf '%s' "$1" > /workspace/README.md`)} sh ${shellQuote(readmeContent)}`
          );
        }

        // 3. Start the persistent IDE stub container
        addLog(project.id, `Starting persistent container: ${containerName}...`);
        const dockerImage = getProjectDockerImage(type);
        await runCommandWithLogs(project.id, `docker run -d --name ${containerName} -v ${volumeName}:/workspace -w /workspace ${dockerImage} tail -f /dev/null`);

        if (type !== 'wide') {
          addLog(project.id, `Installing base packages: ${BASE_ALPINE_PACKAGES.join(', ')}...`);
          await runCommandWithLogs(
            project.id,
            `docker exec ${containerName} sh -c "apk update && apk add --no-cache ${BASE_ALPINE_PACKAGES.join(' ')}"`
          );
        }

        // 4. Update project in database to 'running'
        addLog(project.id, 'Updating database to running status...');
        await prisma.project.update({
          where: { id: project.id },
          data: {
            status: 'running',
            volumeName,
            containerName
          }
        });
        addLog(project.id, 'Docker environment is ready.');
        console.log(`Docker environment for project ${project.id} is ready.`);
      } catch (err) {
        addLog(project.id, `Error during setup: ${err.message}`);
        console.error(`Docker setup failed for project ${project.id}:`, err);
        // Mark as error
        await prisma.project.update({
          where: { id: project.id },
          data: { status: 'error' }
        });
      }
    })();

  } catch (err) {
    console.error('Create project error:', err);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Failed to create project' });
    }
  }
});

// ── Middleware for project access check ──────────────────────────────
async function verifyProjectAccess(req, res, next) {
  const projectId = Number(req.params.id);
  const project = await prisma.project.findFirst({ where: { id: projectId, companyId: req.user.companyId } });
  
  if (!project) return res.status(404).json({ error: 'Project not found' });
  
  if (req.user.role !== 'admin' && project.createdById !== req.user.id) {
    return res.status(403).json({ error: 'Only the project creator or an admin can manage access' });
  }
  
  req.project = project;
  next();
}

// ── PUT /api/projects/:id — update a project ──────────────────────────
router.put('/:id', verifyProjectAccess, async (req, res) => {
  const { name, description } = req.body;
  if (!name) return res.status(400).json({ error: 'Project name is required' });

  try {
    const updatedProject = await prisma.project.update({
      where: { id: req.project.id },
      data: { name, description }
    });
    
    // Attempt to update README in Docker container
    if (req.project.containerName) {
      try {
        await new Promise((resolve, reject) => {
          const child = spawn('docker', ['exec', '-i', req.project.containerName, 'sh', '-c', 'cat > README.md']);
          child.stdin.write(buildReadmeContent(name, description));
          child.stdin.end();
          
          child.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`Docker exec exited with code ${code}`));
          });
          child.on('error', reject);
        });
      } catch (e) {
        console.warn('Could not update README in docker', e);
      }
    }

    return res.json({ project: updatedProject });
  } catch (err) {
    console.error('Update project error:', err);
    return res.status(500).json({ error: 'Failed to update project' });
  }
});

// ── POST /api/projects/:id/members — add a user to a project ──────────
router.post('/:id/members', verifyProjectAccess, async (req, res) => {
  const { userId } = req.body;
  if (!userId) return res.status(400).json({ error: 'userId is required' });

  try {
    const user = await prisma.user.findFirst({ where: { id: Number(userId), companyId: req.user.companyId } });
    if (!user) return res.status(404).json({ error: 'User not found in company' });

    await prisma.projectMember.create({
      data: { projectId: req.project.id, userId: user.id }
    });
    return res.json({ message: 'User added to project' });
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'User already has access to this project' });
    console.error('Add member error:', err);
    return res.status(500).json({ error: 'Failed to add user' });
  }
});

// ── DELETE /api/projects/:id/members/:userId — remove a user ─────────
router.delete('/:id/members/:userId', verifyProjectAccess, async (req, res) => {
  try {
    const removedUserId = Number(req.params.userId);
    const result = await prisma.projectMember.deleteMany({
      where: { projectId: req.project.id, userId: removedUserId }
    });
    if (result.count === 0) return res.status(404).json({ error: 'Access record not found' });
    req.app.get('io')?.to(`user:${removedUserId}`).emit('project:access-revoked', {
      projectId: req.project.id,
      hashedId: Buffer.from(String(req.project.id)).toString('hex'),
    });
    return res.json({ message: 'Access removed' });
  } catch (err) {
    console.error('Remove member error:', err);
    return res.status(500).json({ error: 'Failed to remove user' });
  }
});

// ── DELETE /api/projects/:id — delete a project ──────────────────────
router.delete('/:id', verifyProjectAccess, async (req, res) => {
  // Only the creator or admin can delete the project itself
  if (req.user.role !== 'admin' && req.project.createdById !== req.user.id) {
    return res.status(403).json({ error: 'Only the project creator or an admin can delete this project' });
  }

  try {
    // 1. Attempt to remove Docker resources (ignore errors if they don't exist)
    if (req.project.containerName) {
      await execAsync(`docker rm -f ${req.project.containerName}`).catch(() => {});
    }
    if (req.project.volumeName) {
      await execAsync(`docker volume rm ${req.project.volumeName}`).catch(() => {});
    }
    
    // 2. Fallback local folder removal (if Docker was not used and not a local import)
    if (req.project.type !== 'local') {
      const projectDir = path.join(__dirname, '..', 'projects', String(req.project.id));
      await fs.rm(projectDir, { recursive: true, force: true }).catch(() => {});
    }

    // 3. Delete from DB (cascade handles ProjectMember)
    await prisma.project.delete({ where: { id: req.project.id } });
    
    return res.json({ message: 'Project deleted successfully' });
  } catch (err) {
    console.error('Delete project error:', err);
    return res.status(500).json({ error: 'Failed to delete project' });
  }
});

module.exports = router;
