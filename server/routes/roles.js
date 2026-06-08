/**
 * Role management routes — CRUD for roles and membership management.
 */

const express = require('express');
const router = express.Router();
const prisma = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');

// All routes in this file require authentication
router.use(authMiddleware);

// ── GET /api/roles — list all roles with members ──────────────────────────

router.get('/', requirePermission('roles:view'), async (req, res) => {
  try {
    const roles = await prisma.role.findMany({
      where: { companyId: req.user.companyId },
      orderBy: [
        { system: 'desc' },
        { createdAt: 'asc' }
      ],
      include: {
        members: {
          include: {
            user: true
          }
        }
      }
    });

    const result = roles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      permissions: r.permissions,
      system: r.system,
      memberCount: r.members.length,
      members: r.members.map(m => ({
        id: m.user.id,
        email: m.user.email,
        displayName: m.user.displayName,
      })),
      createdAt: r.createdAt,
    }));

    return res.json({ roles: result });
  } catch (err) {
    console.error('List roles error:', err);
    return res.status(500).json({ error: 'Failed to list roles' });
  }
});

// ── POST /api/roles — create a role ─────────────────────────────────────────

router.post('/', requirePermission('roles:manage'), async (req, res) => {
  const { name, description, permissions } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Role name is required' });
  }

  try {
    const role = await prisma.role.create({
      data: {
        name,
        description: description || '',
        permissions: permissions || '',
        system: 0,
        companyId: req.user.companyId,
      }
    });

    return res.status(201).json({
      role: {
        id: role.id,
        name: role.name,
        description: role.description,
        permissions: role.permissions,
        memberCount: 0,
        members: [],
      },
    });
  } catch (err) {
    console.error('Create role error:', err);
    return res.status(500).json({ error: 'Failed to create role' });
  }
});

// ── PUT /api/roles/:id — update a role ──────────────────────────────────────

router.put('/:id', requirePermission('roles:manage'), async (req, res) => {
  const roleId = Number(req.params.id);
  const existing = await prisma.role.findFirst({
    where: { id: roleId, companyId: req.user.companyId }
  });

  if (!existing) {
    return res.status(404).json({ error: 'Role not found' });
  }

  if (existing.system) {
    return res.status(403).json({ error: 'System roles cannot be modified' });
  }

  const { name, description, permissions } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Role name is required' });
  }

  try {
    const role = await prisma.role.update({
      where: { id: roleId },
      data: {
        name,
        description: description !== undefined ? description : '',
        permissions: permissions !== undefined ? permissions : '',
      }
    });

    return res.json({
      role: {
        id: role.id,
        name: role.name,
        description: role.description,
        permissions: role.permissions,
      },
    });
  } catch (err) {
    console.error('Update role error:', err);
    return res.status(500).json({ error: 'Failed to update role' });
  }
});

// ── DELETE /api/roles/:id — delete a role ───────────────────────────────────

router.delete('/:id', requirePermission('roles:manage'), async (req, res) => {
  const roleId = Number(req.params.id);
  const existing = await prisma.role.findFirst({
    where: { id: roleId, companyId: req.user.companyId }
  });

  if (!existing) {
    return res.status(404).json({ error: 'Role not found' });
  }

  if (existing.system) {
    return res.status(403).json({ error: 'System roles cannot be deleted' });
  }

  try {
    await prisma.role.delete({ where: { id: roleId } });
    return res.json({ message: 'Role deleted' });
  } catch (err) {
    console.error('Delete role error:', err);
    return res.status(500).json({ error: 'Failed to delete role' });
  }
});

// ── POST /api/roles/:id/members — add a member ──────────────────────────────

router.post('/:id/members', requirePermission('roles:manage'), async (req, res) => {
  const roleId = Number(req.params.id);
  const userId = Number(req.body.userId);

  if (!userId) {
    return res.status(400).json({ error: 'userId is required' });
  }

  try {
    const role = await prisma.role.findFirst({
      where: { id: roleId, companyId: req.user.companyId }
    });
    if (!role) return res.status(404).json({ error: 'Role not found' });

    const user = await prisma.user.findFirst({
      where: { id: userId, companyId: req.user.companyId }
    });
    if (!user) return res.status(404).json({ error: 'User not found' });

    await prisma.roleMember.create({
      data: { roleId, userId }
    });

    return res.status(201).json({ message: 'Member added' });
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'User already has this role' });
    }
    console.error('Add role member error:', err);
    return res.status(500).json({ error: 'Failed to add role member' });
  }
});

// ── DELETE /api/roles/:id/members/:userId — remove a member ─────────────────

router.delete('/:id/members/:userId', requirePermission('roles:manage'), async (req, res) => {
  const roleId = Number(req.params.id);
  const userId = Number(req.params.userId);

  try {
    const result = await prisma.roleMember.deleteMany({
      where: { roleId, userId }
    });

    if (result.count === 0) {
      return res.status(404).json({ error: 'Role assignment not found' });
    }

    return res.json({ message: 'Role removed from user' });
  } catch (err) {
    console.error('Remove role member error:', err);
    return res.status(500).json({ error: 'Failed to remove role member' });
  }
});

module.exports = router;
