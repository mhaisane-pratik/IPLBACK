import { Router } from 'express';
import pool from '../config/db';
import { authRequired } from '../middleware/auth';
import { requireRole } from '../middleware/role';

const router = Router();

router.get('/dashboard', authRequired, requireRole(['admin']), async (_req, res) => {
  try {
    const [soldRows] = await pool.query("SELECT COUNT(*) AS sold_count FROM players WHERE status = 'sold'");
    const [unsoldRows] = await pool.query("SELECT COUNT(*) AS unsold_count FROM players WHERE status = 'unsold'");
    const [spendRows] = await pool.query(
      `SELECT t.name, ROUND((t.purse_total - t.purse_remaining), 2) AS spent
       FROM teams t ORDER BY spent DESC`,
    );
    const [historyRows] = await pool.query(
      `SELECT ps.id, p.name AS player_name, t.name AS team_name, ps.sold_price, ps.sale_status, ps.sold_at
       FROM player_sales ps
       LEFT JOIN players p ON p.id = ps.player_id
       LEFT JOIN teams t ON t.id = ps.team_id
       ORDER BY ps.id DESC
       LIMIT 50`,
    );

    return res.status(200).json({
      soldCount: (soldRows as any[])[0].sold_count,
      unsoldCount: (unsoldRows as any[])[0].unsold_count,
      teamSpend: spendRows,
      recentSales: historyRows,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch analytics.', error });
  }
});

export default router;
