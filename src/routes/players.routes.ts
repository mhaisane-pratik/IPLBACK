import { Router } from 'express';
import { z } from 'zod';
import pool from '../config/db';
import { authRequired } from '../middleware/auth';
import { requireRole } from '../middleware/role';

const router = Router();

const createPlayerSchema = z.object({
  name: z.string().min(2).max(120),
  role: z.enum(['batsman', 'bowler', 'all_rounder', 'wicket_keeper']),
  basePrice: z.number().min(0.1).max(50),
  photoUrl: z.string().url().optional().or(z.literal('')),
  nationality: z.string().min(2).max(60).optional(),
  rating: z.number().min(0).max(10).optional(),
});

router.get('/categories', authRequired, async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT role, COUNT(*) AS total
       FROM players
       GROUP BY role
       ORDER BY role ASC`,
    );

    return res.status(200).json({ categories: rows });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch categories.', error });
  }
});

router.get('/', authRequired, async (req, res) => {
  const roleFilter = req.query.role as string | undefined;

  const roleValues = ['batsman', 'bowler', 'all_rounder', 'wicket_keeper'];
  const hasRoleFilter = roleFilter && roleValues.includes(roleFilter);

  try {
    const query = hasRoleFilter
      ? `SELECT p.*, u.name AS added_by_name
         FROM players p
         LEFT JOIN users u ON u.id = p.added_by_user_id
         WHERE p.role = ?
         ORDER BY p.id ASC`
      : `SELECT p.*, u.name AS added_by_name
         FROM players p
         LEFT JOIN users u ON u.id = p.added_by_user_id
         ORDER BY p.id ASC`;

    const [rows] = hasRoleFilter ? await pool.query(query, [roleFilter]) : await pool.query(query);
    return res.status(200).json({ players: rows });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch players.', error });
  }
});

router.post('/', authRequired, requireRole(['admin']), async (req, res) => {
  const parsed = createPlayerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Invalid input.', errors: parsed.error.flatten() });
  }

  const { name, role, basePrice, photoUrl, nationality, rating } = parsed.data;
  const addedByUserId = req.user?.id || null;

  try {
    const [result] = await pool.query(
      `INSERT INTO players (name, role, base_price, photo_url, added_by_user_id, nationality, rating)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [name, role, basePrice, photoUrl || null, addedByUserId, nationality || 'India', rating || 0],
    );

    return res.status(201).json({ message: 'Player created.', playerId: (result as any).insertId });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to create player.', error });
  }
});

router.put('/:id', authRequired, requireRole(['admin']), async (req, res) => {
  const parsed = createPlayerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Invalid input.', errors: parsed.error.flatten() });
  }

  const playerId = Number(req.params.id);
  const { name, role, basePrice, photoUrl, nationality, rating } = parsed.data;

  try {
    await pool.query(
      `UPDATE players
       SET name = ?, role = ?, base_price = ?, photo_url = ?, nationality = ?, rating = ?
       WHERE id = ?`,
      [name, role, basePrice, photoUrl || null, nationality || 'India', rating || 0, playerId],
    );

    return res.status(200).json({ message: 'Player updated.' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update player.', error });
  }
});

router.delete('/:id', authRequired, requireRole(['admin']), async (req, res) => {
  const playerId = Number(req.params.id);

  try {
    await pool.query('DELETE FROM players WHERE id = ?', [playerId]);
    return res.status(200).json({ message: 'Player deleted.' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to delete player.', error });
  }
});

export default router;
