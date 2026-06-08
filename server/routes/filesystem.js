/**
 * Filesystem browser routes — allows authenticated users to browse
 * the server's directory tree for local folder import.
 */

const express = require('express');
const router = express.Router();
const fs = require('fs/promises');
const path = require('path');
const { authMiddleware } = require('../middleware/auth');

router.use(authMiddleware);

// Only admins can browse the server filesystem
router.use((req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only admins can browse the server filesystem' });
  }
  next();
});

// GET /api/filesystem/browse?path=/some/path
router.get('/browse', async (req, res) => {
  let dirPath = req.query.path || '/';

  // Normalize and resolve
  try {
    dirPath = path.resolve(dirPath);
  } catch {
    return res.status(400).json({ error: 'Invalid path' });
  }

  try {
    const stat = await fs.stat(dirPath);
    if (!stat.isDirectory()) {
      return res.status(400).json({ error: 'Not a directory' });
    }

    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    const dirs = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      // Skip hidden dirs
      if (entry.name.startsWith('.')) continue;
      dirs.push(entry.name);
    }

    dirs.sort((a, b) => a.localeCompare(b));

    // Build parent path
    const parent = dirPath === '/' ? null : path.dirname(dirPath);

    return res.json({
      current: dirPath,
      parent,
      dirs,
    });
  } catch (err) {
    if (err.code === 'EACCES') {
      return res.status(403).json({ error: 'Permission denied', current: dirPath });
    }
    if (err.code === 'ENOENT') {
      return res.status(404).json({ error: 'Path not found' });
    }
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
