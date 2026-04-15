import { Router } from 'express';
import { z } from 'zod';
import pool from '../config/db';
import { authRequired } from '../middleware/auth';
import { requireRole } from '../middleware/role';
import AuctionEngine from '../utils/auctionEngine';

const bidSchema = z.object({
  teamId: z.number().int().positive(),
  amount: z.number().positive(),
});

const createAuctionRouter = (auctionEngine: AuctionEngine) => {
  const router = Router();

  router.get('/state', authRequired, async (_req, res) => {
    return res.status(200).json({ state: auctionEngine.getState() });
  });

  router.post('/start', authRequired, requireRole(['admin']), async (_req, res) => {
    try {
      const state = await auctionEngine.startAuction();
      return res.status(200).json({ message: 'Auction started.', state });
    } catch (error) {
      return res.status(500).json({ message: 'Failed to start auction.', error });
    }
  });

  router.post('/pause', authRequired, requireRole(['admin']), async (_req, res) => {
    const state = auctionEngine.pauseAuction();
    return res.status(200).json({ message: 'Auction paused.', state });
  });

  router.post('/resume', authRequired, requireRole(['admin']), async (_req, res) => {
    const state = auctionEngine.resumeAuction();
    return res.status(200).json({ message: 'Auction resumed.', state });
  });

  router.post('/next', authRequired, requireRole(['admin']), async (_req, res) => {
    try {
      const state = await auctionEngine.finalizeCurrentPlayer();
      return res.status(200).json({ message: 'Moved to next player.', state });
    } catch (error) {
      return res.status(500).json({ message: 'Failed to move next.', error });
    }
  });

  router.post('/sold', authRequired, requireRole(['admin']), async (_req, res) => {
    try {
      const state = await auctionEngine.hammerSold();
      return res.status(200).json({ message: 'Player hammered SOLD.', state });
    } catch (error: any) {
      return res.status(400).json({ message: error?.message || 'Failed to hammer sold.' });
    }
  });

  router.post('/recall-round', authRequired, requireRole(['admin']), async (_req, res) => {
    try {
      const state = await auctionEngine.startRecallRound();
      return res.status(200).json({ message: 'Recall round started.', state });
    } catch (error: any) {
      return res.status(400).json({ message: error?.message || 'Failed to start recall round.' });
    }
  });

  router.post('/bid', authRequired, requireRole(['admin', 'team_owner']), async (req, res) => {
    const parsed = bidSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: 'Invalid bid payload.', errors: parsed.error.flatten() });
    }

    try {
      const userId = req.user?.id;
      const state = await auctionEngine.placeBid(parsed.data.teamId, parsed.data.amount, userId);
      return res.status(200).json({ message: 'Bid placed.', state });
    } catch (error: any) {
      return res.status(400).json({ message: error?.message || 'Bid failed.' });
    }
  });

  router.get('/history', authRequired, async (_req, res) => {
    try {
      const [bidRows] = await pool.query(
        `SELECT b.id, b.amount, b.created_at, p.name AS player_name, t.name AS team_name
         FROM bids b
         JOIN players p ON p.id = b.player_id
         JOIN teams t ON t.id = b.team_id
         ORDER BY b.id DESC
         LIMIT 100`,
      );

      const [saleRows] = await pool.query(
        `SELECT ps.id, ps.sale_status, ps.sold_price, ps.sold_at, p.name AS player_name, t.name AS team_name
         FROM player_sales ps
         LEFT JOIN players p ON p.id = ps.player_id
         LEFT JOIN teams t ON t.id = ps.team_id
         ORDER BY ps.id DESC
         LIMIT 100`,
      );

      return res.status(200).json({ bids: bidRows, sales: saleRows });
    } catch (error) {
      return res.status(500).json({ message: 'Failed to fetch auction history.', error });
    }
  });

  return router;
};

export default createAuctionRouter;
