/**
 * Initialization route — one-time setup that creates the first company and
 * its admin user.
 */

const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../db');
const { JWT_SECRET } = require('../middleware/auth');

// POST /api/init
router.post('/', async (req, res) => {
  const { companyName, adminEmail, adminPassword, adminName } = req.body;

  // ── Validate required fields ───────────────────────────────────────────────
  if (!companyName || !adminEmail || !adminPassword || !adminName) {
    return res.status(400).json({
      error: 'All fields are required: companyName, adminEmail, adminPassword, adminName',
    });
  }

  // ── Only allow init once ───────────────────────────────────────────────────
  const existing = await prisma.company.findFirst();
  if (existing) {
    return res.status(409).json({ error: 'System is already initialized' });
  }

  // ── Create company + admin inside a transaction ────────────────────────────
  try {
    const result = await prisma.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: { name: companyName },
      });

      const passwordHash = bcrypt.hashSync(adminPassword, 10);

      const user = await tx.user.create({
        data: {
          email: adminEmail,
          passwordHash,
          displayName: adminName,
          role: 'admin',
          companyId: company.id,
        },
      });

      // Create Administrator system role
      const adminRole = await tx.role.create({
        data: {
          name: 'Administrator',
          description: 'Full system access',
          permissions: '*',
          system: 1,
          companyId: company.id,
        },
      });

      // Create Project Manager system role
      await tx.role.create({
        data: {
          name: 'Project Manager',
          description: 'Responsible for process and team management',
          permissions: 'projects:create, projects:edit, tasks:assign, reports:view',
          system: 1,
          companyId: company.id,
        },
      });

      // Create Developer system role
      await tx.role.create({
        data: {
          name: 'Developer',
          description: 'Technical task executor',
          permissions: 'projects:view, tasks:edit_own, comments:create',
          system: 1,
          companyId: company.id,
        },
      });

      // Assign admin user to Administrator role
      await tx.roleMember.create({
        data: {
          roleId: adminRole.id,
          userId: user.id,
        },
      });

      return { companyId: company.id, userId: user.id };
    });

    const { companyId, userId } = result;

    // Issue JWT
    const token = jwt.sign(
      { id: userId, email: adminEmail, role: 'admin', companyId },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    return res.status(201).json({
      token,
      user: {
        id: userId,
        email: adminEmail,
        displayName: adminName,
        role: 'admin',
        companyId,
      },
    });
  } catch (err) {
    console.error('Init error:', err);
    return res.status(500).json({ error: 'Failed to initialize system' });
  }
});

module.exports = router;
