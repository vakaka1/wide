const express = require('express');
const router = express.Router();
const prisma = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');

// GET /api/settings - Get all settings
router.get('/', authMiddleware, requirePermission('manage_settings'), async (req, res) => {
  try {
    const settings = await prisma.setting.findMany();
    const settingsMap = settings.reduce((acc, s) => {
      acc[s.key] = s.value;
      return acc;
    }, {});
    
    // Provide defaults if not set
    if (!settingsMap.auth_token_lifetime) {
      settingsMap.auth_token_lifetime = '24h';
    }
    if (!settingsMap.password_min_length) {
      settingsMap.password_min_length = '8';
    }

    res.json(settingsMap);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
});

// POST /api/settings - Update settings
router.post('/', authMiddleware, requirePermission('manage_settings'), async (req, res) => {
  const { auth_token_lifetime, password_min_length } = req.body;

  try {
    if (auth_token_lifetime) {
      await prisma.setting.upsert({
        where: { key: 'auth_token_lifetime' },
        update: { value: auth_token_lifetime },
        create: { key: 'auth_token_lifetime', value: auth_token_lifetime },
      });
    }

    if (password_min_length) {
      await prisma.setting.upsert({
        where: { key: 'password_min_length' },
        update: { value: String(password_min_length) },
        create: { key: 'password_min_length', value: String(password_min_length) },
      });
    }

    res.json({ message: 'Settings updated successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

module.exports = router;
