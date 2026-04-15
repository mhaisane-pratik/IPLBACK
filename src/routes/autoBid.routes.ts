import { Router } from 'express';
import { z } from 'zod';
import pool from '../config/db';
import { authRequired } from '../middleware/auth';
import { requireRole } from '../middleware/role';

const router = Router();

const ruleSchema = z.object({
  teamId: z.number().int().positive(),
  isEnabled: z.boolean(),
  maxBid: z.number().positive(),
  incrementBy: z.number().min(0.1).max(5),
});

router.get('/rules', authRequired, requireRole(['admin', 'team_owner']), async (req, res) => {
  try {
    const isOwner = req.user?.role === 'team_owner';
    const userId = req.user?.id;

    const query = isOwner
      ? `SELECT abr.id, abr.team_id, abr.is_enabled, abr.max_bid, abr.increment_by, abr.updated_at, t.name AS team_name
         FROM auto_bid_rules abr
         JOIN teams t ON t.id = abr.team_id
         WHERE t.owner_user_id = ?
         ORDER BY abr.id DESC`
      : `SELECT abr.id, abr.team_id, abr.is_enabled, abr.max_bid, abr.increment_by, abr.updated_at, t.name AS team_name
         FROM auto_bid_rules abr
         JOIN teams t ON t.id = abr.team_id
         ORDER BY abr.id DESC`;

    const [rows] = isOwner ? await pool.query(query, [userId]) : await pool.query(query);
    return res.status(200).json({ rules: rows });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch auto-bid rules.', error });
  }
});

router.post('/rules', authRequired, requireRole(['admin', 'team_owner']), async (req, res) => {
  const parsed = ruleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Invalid rule payload.', errors: parsed.error.flatten() });
  }

  const { teamId, isEnabled, maxBid, incrementBy } = parsed.data;
  const user = req.user;

  try {
    if (user?.role === 'team_owner') {
      const [teamRows] = await pool.query('SELECT id FROM teams WHERE id = ? AND owner_user_id = ? LIMIT 1', [
        teamId,
        user.id,
      ]);

      if ((teamRows as any[]).length === 0) {
        return res.status(403).json({ message: 'You can create auto-bid only for your team.' });
      }
    }

    await pool.query(
      `INSERT INTO auto_bid_rules (team_id, is_enabled, max_bid, increment_by, created_by_user_id)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         is_enabled = VALUES(is_enabled),
         max_bid = VALUES(max_bid),
         increment_by = VALUES(increment_by),
         created_by_user_id = VALUES(created_by_user_id)`,
      [teamId, isEnabled ? 1 : 0, maxBid, incrementBy, user?.id || null],
    );

    return res.status(200).json({ message: 'Auto-bid rule saved.' });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to save auto-bid rule.', error });
  }
});

export default router;
