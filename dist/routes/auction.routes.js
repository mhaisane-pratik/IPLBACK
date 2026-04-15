"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const db_1 = __importDefault(require("../config/db"));
const auth_1 = require("../middleware/auth");
const role_1 = require("../middleware/role");
const bidSchema = zod_1.z.object({
    teamId: zod_1.z.number().int().positive(),
    amount: zod_1.z.number().positive(),
});
const createAuctionRouter = (auctionEngine) => {
    const router = (0, express_1.Router)();
    router.get('/state', auth_1.authRequired, async (_req, res) => {
        return res.status(200).json({ state: auctionEngine.getState() });
    });
    router.post('/start', auth_1.authRequired, (0, role_1.requireRole)(['admin']), async (_req, res) => {
        try {
            const state = await auctionEngine.startAuction();
            return res.status(200).json({ message: 'Auction started.', state });
        }
        catch (error) {
            return res.status(500).json({ message: 'Failed to start auction.', error });
        }
    });
    router.post('/pause', auth_1.authRequired, (0, role_1.requireRole)(['admin']), async (_req, res) => {
        const state = auctionEngine.pauseAuction();
        return res.status(200).json({ message: 'Auction paused.', state });
    });
    router.post('/resume', auth_1.authRequired, (0, role_1.requireRole)(['admin']), async (_req, res) => {
        const state = auctionEngine.resumeAuction();
        return res.status(200).json({ message: 'Auction resumed.', state });
    });
    router.post('/next', auth_1.authRequired, (0, role_1.requireRole)(['admin']), async (_req, res) => {
        try {
            const state = await auctionEngine.finalizeCurrentPlayer();
            return res.status(200).json({ message: 'Moved to next player.', state });
        }
        catch (error) {
            return res.status(500).json({ message: 'Failed to move next.', error });
        }
    });
    router.post('/sold', auth_1.authRequired, (0, role_1.requireRole)(['admin']), async (_req, res) => {
        try {
            const state = await auctionEngine.hammerSold();
            return res.status(200).json({ message: 'Player hammered SOLD.', state });
        }
        catch (error) {
            return res.status(400).json({ message: error?.message || 'Failed to hammer sold.' });
        }
    });
    router.post('/recall-round', auth_1.authRequired, (0, role_1.requireRole)(['admin']), async (_req, res) => {
        try {
            const state = await auctionEngine.startRecallRound();
            return res.status(200).json({ message: 'Recall round started.', state });
        }
        catch (error) {
            return res.status(400).json({ message: error?.message || 'Failed to start recall round.' });
        }
    });
    router.post('/bid', auth_1.authRequired, (0, role_1.requireRole)(['admin', 'team_owner']), async (req, res) => {
        const parsed = bidSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ message: 'Invalid bid payload.', errors: parsed.error.flatten() });
        }
        try {
            const userId = req.user?.id;
            const state = await auctionEngine.placeBid(parsed.data.teamId, parsed.data.amount, userId);
            return res.status(200).json({ message: 'Bid placed.', state });
        }
        catch (error) {
            return res.status(400).json({ message: error?.message || 'Bid failed.' });
        }
    });
    router.get('/history', auth_1.authRequired, async (_req, res) => {
        try {
            const [bidRows] = await db_1.default.query(`SELECT b.id, b.amount, b.created_at, p.name AS player_name, t.name AS team_name
         FROM bids b
         JOIN players p ON p.id = b.player_id
         JOIN teams t ON t.id = b.team_id
         ORDER BY b.id DESC
         LIMIT 100`);
            const [saleRows] = await db_1.default.query(`SELECT ps.id, ps.sale_status, ps.sold_price, ps.sold_at, p.name AS player_name, t.name AS team_name
         FROM player_sales ps
         LEFT JOIN players p ON p.id = ps.player_id
         LEFT JOIN teams t ON t.id = ps.team_id
         ORDER BY ps.id DESC
         LIMIT 100`);
            return res.status(200).json({ bids: bidRows, sales: saleRows });
        }
        catch (error) {
            return res.status(500).json({ message: 'Failed to fetch auction history.', error });
        }
    });
    return router;
};
exports.default = createAuctionRouter;
//# sourceMappingURL=auction.routes.js.map