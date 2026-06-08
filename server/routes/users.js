/**
 * User management routes — CRUD operations for users within the company.
 */

const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const prisma = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');

// All routes in this file require authentication
router.use(authMiddleware);

// ── GET /api/users — list all users in the company ──────────────────────────

router.get('/', requirePermission('users:view'), async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      where: { companyId: req.user.companyId },
      orderBy: { createdAt: 'asc' },
      include: {
        groups: {
          include: {
            group: {
              include: {
                roles: {
                  include: {
                    role: true
                  }
                }
              }
            }
          }
        },
        roles: {
          include: {
            role: true
          }
        }
      }
    });

    const result = users.map((u) => {
      const directRoles = u.roles.map(r => ({ id: r.role.id, name: r.role.name, system: r.role.system, source: 'direct' }));
      
      const inheritedRoles = [];
      u.groups.forEach(gm => {
        gm.group.roles.forEach(gr => {
          if (!directRoles.some(dr => dr.id === gr.role.id) && !inheritedRoles.some(ir => ir.id === gr.role.id)) {
            inheritedRoles.push({ id: gr.role.id, name: gr.role.name, system: gr.role.system, source: 'group', groupName: gm.group.name });
          }
        });
      });

      return {
        id: u.id,
        email: u.email,
        displayName: u.displayName,
        role: u.role,
        createdAt: u.createdAt,
        groups: u.groups.map(g => ({ id: g.group.id, name: g.group.name })),
        roles: [...directRoles, ...inheritedRoles],
      };
    });

    return res.json({ users: result });
  } catch (err) {
    console.error('List users error:', err);
    return res.status(500).json({ error: 'Failed to list users' });
  }
});

// ── POST /api/users — create a new user ─────────────────────────────────────

router.post('/', requirePermission('users:manage'), async (req, res) => {
  const { email, password, displayName, role, roleIds, groupIds } = req.body;

  if (!email || !password || !displayName) {
    return res.status(400).json({ error: 'email, password, and displayName are required' });
  }

  // Validate password length
  const minLengthSetting = await prisma.setting.findUnique({ where: { key: 'password_min_length' } });
  const minLength = minLengthSetting ? parseInt(minLengthSetting.value) : 8;
  if (password.length < minLength) {
    return res.status(400).json({ error: `Password must be at least ${minLength} characters long` });
  }

  const validRole = role === 'admin' ? 'admin' : 'user';
  const passwordHash = bcrypt.hashSync(password, 10);

  try {
    const user = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email,
          passwordHash,
          displayName,
          role: validRole,
          companyId: req.user.companyId,
        },
      });

      if (Array.isArray(roleIds)) {
        for (const rId of roleIds.map(Number)) {
          const roleExists = await tx.role.findFirst({
            where: { id: rId, companyId: req.user.companyId }
          });
          if (roleExists) {
            await tx.roleMember.create({
              data: { roleId: rId, userId: newUser.id }
            });
          }
        }
      }

      if (Array.isArray(groupIds)) {
        for (const gId of groupIds.map(Number)) {
          const groupExists = await tx.group.findFirst({
            where: { id: gId, companyId: req.user.companyId }
          });
          if (groupExists) {
            await tx.groupMember.create({
              data: { groupId: gId, userId: newUser.id }
            });
          }
        }
      }
      return newUser;
    });

    return res.status(201).json({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        companyId: user.companyId,
      },
    });
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'A user with that email already exists' });
    }
    console.error('Create user error:', err);
    return res.status(500).json({ error: 'Failed to create user' });
  }
});

// ── PUT /api/users/:id — update a user ──────────────────────────────────────

router.put('/:id', requirePermission('users:manage'), async (req, res) => {
  const userId = Number(req.params.id);
  const existing = await prisma.user.findFirst({
    where: { id: userId, companyId: req.user.companyId }
  });

  if (!existing) {
    return res.status(404).json({ error: 'User not found' });
  }

  const { email, displayName, role, password, roleIds, groupIds } = req.body;

  if (password) {
    const minLengthSetting = await prisma.setting.findUnique({ where: { key: 'password_min_length' } });
    const minLength = minLengthSetting ? parseInt(minLengthSetting.value) : 8;
    if (password.length < minLength) {
      return res.status(400).json({ error: `Password must be at least ${minLength} characters long` });
    }
  }

  const data = {};
  if (email !== undefined) data.email = email;
  if (displayName !== undefined) data.displayName = displayName;
  if (role !== undefined) data.role = role === 'admin' ? 'admin' : 'user';
  if (password) data.passwordHash = bcrypt.hashSync(password, 10);

  try {
    await prisma.$transaction(async (tx) => {
      if (Object.keys(data).length > 0) {
        await tx.user.update({
          where: { id: userId },
          data
        });
      }

      if (roleIds !== undefined) {
        await tx.roleMember.deleteMany({ where: { userId } });
        if (Array.isArray(roleIds)) {
          for (const rId of roleIds.map(Number)) {
            const roleExists = await tx.role.findFirst({
              where: { id: rId, companyId: req.user.companyId }
            });
            if (roleExists) {
              await tx.roleMember.create({
                data: { roleId: rId, userId }
              });
            }
          }
        }
      }

      if (groupIds !== undefined) {
        await tx.groupMember.deleteMany({ where: { userId } });
        if (Array.isArray(groupIds)) {
          for (const gId of groupIds.map(Number)) {
            const groupExists = await tx.group.findFirst({
              where: { id: gId, companyId: req.user.companyId }
            });
            if (groupExists) {
              await tx.groupMember.create({
                data: { groupId: gId, userId }
              });
            }
          }
        }
      }
    });

    const updated = await prisma.user.findUnique({ where: { id: userId } });

    return res.json({
      user: {
        id: updated.id,
        email: updated.email,
        displayName: updated.displayName,
        role: updated.role,
        companyId: updated.companyId,
        createdAt: updated.createdAt,
      },
    });
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'A user with that email already exists' });
    }
    console.error('Update user error:', err);
    return res.status(500).json({ error: 'Failed to update user' });
  }
});

// ── DELETE /api/users/:id — delete a user ───────────────────────────────────

router.delete('/:id', requirePermission('users:manage'), async (req, res) => {
  const userId = Number(req.params.id);

  if (userId === req.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own account' });
  }

  const existing = await prisma.user.findFirst({
    where: { id: userId, companyId: req.user.companyId }
  });

  if (!existing) {
    return res.status(404).json({ error: 'User not found' });
  }

  try {
    await prisma.user.delete({ where: { id: userId } });
    return res.json({ message: 'User deleted' });
  } catch (err) {
    console.error('Delete user error:', err);
    return res.status(500).json({ error: 'Failed to delete user' });
  }
});

module.exports = router;
