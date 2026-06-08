/**
 * Status route — lets the frontend know whether the system has been
 * initialized (i.e. whether a company already exists).
 */

const express = require('express');
const router = express.Router();
const prisma = require('../db');

// GET /api/status
router.get('/', async (req, res) => {
  try {
    const company = await prisma.company.findFirst({
      select: { id: true, name: true }
    });

    if (company) {
      return res.json({ initialized: true, company: { name: company.name } });
    }

    return res.json({ initialized: false, company: null });
  } catch (err) {
    console.error('Status check error:', err);
    return res.status(500).json({ error: 'Database connection failed' });
  }
});

module.exports = router;
