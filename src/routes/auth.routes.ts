import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import pool from '../config/db';
import { authRequired } from '../middleware/auth';

const router = Router();

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(['admin', 'team_owner']),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({ message: 'Invalid input.', errors: parsed.error.flatten() });
  }

  const { name, email, password, role } = parsed.data;

  try {
    const [existingRows] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);

    if ((existingRows as any[]).length > 0) {
      return res.status(409).json({ message: 'Email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const [result] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [name, email, passwordHash, role],
    );

    const userId = (result as any).insertId as number;
    const token = jwt.sign(
      { id: userId, email, role },
      process.env.JWT_SECRET || 'dev_secret',
      { expiresIn: '8h' },
    );

    return res.status(201).json({
      message: 'Registration successful.',
      token,
      user: { id: userId, name, email, role },
    });
  } catch (error) {
    return res.status(500).json({ message: 'Registration failed.', error });
  }
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({ message: 'Invalid input.', errors: parsed.error.flatten() });
  }

  const { email, password } = parsed.data;

  try {
    const [rows] = await pool.query(
      'SELECT id, name, email, role, password_hash FROM users WHERE email = ? LIMIT 1',
      [email],
    );

    if ((rows as any[]).length === 0) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    const user = (rows as any[])[0];
    const passwordOk = await bcrypt.compare(password, user.password_hash);

    if (!passwordOk) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET || 'dev_secret',
      { expiresIn: '8h' },
    );

    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch (error) {
    return res.status(500).json({ message: 'Login failed.', error });
  }
});

router.get('/me', authRequired, async (req, res) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ message: 'Unauthorized.' });
    }

    const [rows] = await pool.query(
      'SELECT id, name, email, role, created_at FROM users WHERE id = ? LIMIT 1',
      [userId],
    );

    if ((rows as any[]).length === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }

    return res.status(200).json({ user: (rows as any[])[0] });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to fetch user profile.', error });
  }
});

export default router;
