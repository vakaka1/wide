/**
 * Authentication routes — login and "who am I" endpoint.
 */

const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../db');
const { authMiddleware, JWT_SECRET } = require('../middleware/auth');
const { getPermissions } = require('../middleware/permissions');

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const valid = bcrypt.compareSync(password, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  // Get token lifetime from settings
  const lifetimeSetting = await prisma.setting.findUnique({
    where: { key: 'auth_token_lifetime' },
  });
  const expiresIn = lifetimeSetting ? lifetimeSetting.value : '24h';

  const permissions = await getPermissions(user.id, user.role);

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role, companyId: user.companyId },
    JWT_SECRET,
    { expiresIn }
  );

  return res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      companyId: user.companyId,
      permissions
    },
  });
});

// GET /api/auth/me — return the currently authenticated user
router.get('/me', authMiddleware, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
  });

  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  const permissions = await getPermissions(user.id, user.role);

  return res.json({
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      companyId: user.companyId,
      createdAt: user.createdAt,
      permissions
    },
  });
});

// POST /api/auth/change-password
router.post('/change-password', authMiddleware, async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current and new passwords are required' });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const valid = bcrypt.compareSync(currentPassword, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid current password' });
    }

    // Validate password length based on settings
    const minLengthSetting = await prisma.setting.findUnique({ where: { key: 'password_min_length' } });
    const minLength = minLengthSetting ? parseInt(minLengthSetting.value) : 8;
    if (newPassword.length < minLength) {
      return res.status(400).json({ error: `New password must be at least ${minLength} characters long` });
    }

    const passwordHash = bcrypt.hashSync(newPassword, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    return res.json({ message: 'Password changed successfully' });
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
