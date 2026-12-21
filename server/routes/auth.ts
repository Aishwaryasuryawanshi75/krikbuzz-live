import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db.js';
import { hashPassword, verifyPassword, signToken, requireAuth, type UserRole } from '../auth.js';

export const authRouter = Router();

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

authRouter.post('/signup', async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';

    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }
    if (name.length < 2 || name.length > 50) {
      res.status(400).json({ error: 'Name must be between 2 and 50 characters.' });
      return;
    }

    const db = getDb();
    const existing = await db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    // Security (M1): public signup ALWAYS creates a 'fan' account (never 'admin')
    const user = {
      id: `usr_${crypto.randomUUID().slice(0, 12)}`,
      email,
      name,
      role: 'fan' as UserRole,
    };

    await db.run(
      `INSERT INTO users (id, email, name, password_hash, role, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [user.id, user.email, user.name, hashPassword(password), user.role, new Date().toISOString()]
    );

    const token = signToken(user);
    res.status(201).json({ token, user });
  } catch (err) {
    console.error('[auth/signup]', err);
    res.status(500).json({ error: 'Failed to create account.' });
  }
});

authRouter.post('/login', async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const db = getDb();
    const row = await db.get<UserRow>(
      'SELECT id, email, name, password_hash, role FROM users WHERE email = ?',
      [email]
    );

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user = {
      id: row.id,
      email: row.email,
      name: row.name,
      role: (row.role === 'admin' ? 'admin' : 'fan') as UserRole,
    };

    const token = signToken(user);
    res.json({ token, user });
  } catch (err) {
    console.error('[auth/login]', err);
    res.status(500).json({ error: 'Failed to log in.' });
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});
