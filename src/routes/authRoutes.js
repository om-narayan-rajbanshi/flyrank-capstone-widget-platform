const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const pool = require('../db/pool');

const router = express.Router();

const authSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

router.post('/register', async (req, res, next) => {
  try {
    const parsed = authSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });

    const hash = await bcrypt.hash(parsed.data.password, 10);
    const { rows } = await pool.query(
      `INSERT INTO tenants (email, password_hash) VALUES ($1, $2) RETURNING id, email`,
      [parsed.data.email.toLowerCase(), hash]
    );
    const token = jwt.sign({ tenantId: rows[0].id }, process.env.JWT_SECRET, { expiresIn: '24h' });
    res.status(201).json({ token, tenant: rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Email already registered' });
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = authSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid credentials format' });

    const { rows } = await pool.query(`SELECT * FROM tenants WHERE email = $1`, [parsed.data.email.toLowerCase()]);
    const tenant = rows[0];
    if (!tenant || !(await bcrypt.compare(parsed.data.password, tenant.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = jwt.sign({ tenantId: tenant.id }, process.env.JWT_SECRET, { expiresIn: '24h' });
    res.json({ token, tenant: { id: tenant.id, email: tenant.email } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;