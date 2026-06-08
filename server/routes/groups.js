/**
 * Group management routes — CRUD for groups and membership management.
 */

const express = require('express');
const router = express.Router();
const prisma = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');

// All routes in this file require authentication
router.use(authMiddleware);

// ── GET /api/groups — list all groups with members and roles ────────────────

router.get('/', requirePermission('groups:view'), async (req, res) => {
  try {
    const groups = await prisma.group.findMany({
      where: { companyId: req.user.companyId },
      orderBy: { createdAt: 'asc' },
      include: {
        members: {
          include: {
            user: true
          }
        },
        roles: {
          include: {
            role: true
          }
        }
      }
    });

    const result = groups.map((g) => ({
      id: g.id,
      name: g.name,
      description: g.description,
      memberCount: g.members.length,
      members: g.members.map(m => ({
        id: m.user.id,
        email: m.user.email,
        displayName: m.user.displayName,
      })),
      roleIds: g.roles.map(r => r.role.id),
      roles: g.roles.map(r => ({ id: r.role.id, name: r.role.name })),
      createdAt: g.createdAt,
    }));

    return res.json({ groups: result });
  } catch (err) {
    console.error('List groups error:', err);
    return res.status(500).json({ error: 'Failed to list groups' });
  }
});

// ── POST /api/groups — create a group ───────────────────────────────────────

router.post('/', requirePermission('groups:manage'), async (req, res) => {
  const { name, description, roleIds } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Group name is required' });
  }

  try {
    const group = await prisma.$transaction(async (tx) => {
      const newGroup = await tx.group.create({
        data: {
          name,
          description: description || '',
          companyId: req.user.companyId,
        },
      });

      if (Array.isArray(roleIds)) {
        for (const rId of roleIds) {
          await tx.groupRole.create({
            data: { groupId: newGroup.id, roleId: rId }
          });
        }
      }
      return newGroup;
    });

    return res.status(201).json({ group });
  } catch (err) {
    console.error('Create group error:', err);
    return res.status(500).json({ error: 'Failed to create group' });
  }
});

// ── PUT /api/groups/:id — update a group ────────────────────────────────────

router.put('/:id', requirePermission('groups:manage'), async (req, res) => {
  const groupId = Number(req.params.id);
  const { name, description, roleIds } = req.body;

  try {
    await prisma.$transaction(async (tx) => {
      await tx.group.update({
        where: { id: groupId },
        data: {
          name,
          description: description !== undefined ? description : '',
        }
      });

      if (roleIds !== undefined) {
        await tx.groupRole.deleteMany({ where: { groupId } });
        if (Array.isArray(roleIds)) {
          for (const rId of roleIds) {
            await tx.groupRole.create({
              data: { groupId, roleId: rId }
            });
          }
        }
      }
    });

    return res.json({ message: 'Group updated' });
  } catch (err) {
    console.error('Update group error:', err);
    return res.status(500).json({ error: 'Failed to update group' });
  }
});

// ── DELETE /api/groups/:id — delete a group ─────────────────────────────────

router.delete('/:id', requirePermission('groups:manage'), async (req, res) => {
  const groupId = Number(req.params.id);
  const existing = await prisma.group.findFirst({
    where: { id: groupId, companyId: req.user.companyId }
  });

  if (!existing) {
    return res.status(404).json({ error: 'Group not found' });
  }

  try {
    await prisma.group.delete({ where: { id: groupId } });
    return res.json({ message: 'Group deleted' });
  } catch (err) {
    console.error('Delete group error:', err);
    return res.status(500).json({ error: 'Failed to delete group' });
  }
});

// ── POST /api/groups/:id/members — add a member ─────────────────────────────

router.post('/:id/members', requirePermission('groups:manage'), async (req, res) => {
  const groupId = Number(req.params.id);
  const userId = Number(req.body.userId);

  if (!userId) {
    return res.status(400).json({ error: 'userId is required' });
  }

  try {
    const group = await prisma.group.findFirst({
      where: { id: groupId, companyId: req.user.companyId }
    });
    if (!group) return res.status(404).json({ error: 'Group not found' });

    const user = await prisma.user.findFirst({
      where: { id: userId, companyId: req.user.companyId }
    });
    if (!user) return res.status(404).json({ error: 'User not found' });

    await prisma.groupMember.create({
      data: { groupId, userId }
    });

    return res.status(201).json({ message: 'Member added' });
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'User is already a member of this group' });
    }
    console.error('Add member error:', err);
    return res.status(500).json({ error: 'Failed to add member' });
  }
});

// ── DELETE /api/groups/:id/members/:userId — remove a member ────────────────

router.delete('/:id/members/:userId', requirePermission('groups:manage'), async (req, res) => {
  const groupId = Number(req.params.id);
  const userId = Number(req.params.userId);

  try {
    const result = await prisma.groupMember.deleteMany({
      where: { groupId, userId }
    });

    if (result.count === 0) {
      return res.status(404).json({ error: 'Membership not found' });
    }

    return res.json({ message: 'Member removed' });
  } catch (err) {
    console.error('Remove member error:', err);
    return res.status(500).json({ error: 'Failed to remove member' });
  }
});

module.exports = router;
