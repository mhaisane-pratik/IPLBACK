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
const router = (0, express_1.Router)();
const ruleSchema = zod_1.z.object({
    teamId: zod_1.z.number().int().positive(),
    isEnabled: zod_1.z.boolean(),
    maxBid: zod_1.z.number().positive(),
    incrementBy: zod_1.z.number().min(0.1).max(5),
});
router.get('/rules', auth_1.authRequired, (0, role_1.requireRole)(['admin', 'team_owner']), async (req, res) => {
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
        const [rows] = isOwner ? await db_1.default.query(query, [userId]) : await db_1.default.query(query);
        return res.status(200).json({ rules: rows });
    }
    catch (error) {
        return res.status(500).json({ message: 'Failed to fetch auto-bid rules.', error });
    }
});
router.post('/rules', auth_1.authRequired, (0, role_1.requireRole)(['admin', 'team_owner']), async (req, res) => {
    const parsed = ruleSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ message: 'Invalid rule payload.', errors: parsed.error.flatten() });
    }
    const { teamId, isEnabled, maxBid, incrementBy } = parsed.data;
    const user = req.user;
    try {
        if (user?.role === 'team_owner') {
            const [teamRows] = await db_1.default.query('SELECT id FROM teams WHERE id = ? AND owner_user_id = ? LIMIT 1', [
                teamId,
                user.id,
            ]);
            if (teamRows.length === 0) {
                return res.status(403).json({ message: 'You can create auto-bid only for your team.' });
            }
        }
        await db_1.default.query(`INSERT INTO auto_bid_rules (team_id, is_enabled, max_bid, increment_by, created_by_user_id)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         is_enabled = VALUES(is_enabled),
         max_bid = VALUES(max_bid),
         increment_by = VALUES(increment_by),
         created_by_user_id = VALUES(created_by_user_id)`, [teamId, isEnabled ? 1 : 0, maxBid, incrementBy, user?.id || null]);
        return res.status(200).json({ message: 'Auto-bid rule saved.' });
    }
    catch (error) {
        return res.status(500).json({ message: 'Failed to save auto-bid rule.', error });
    }
});
exports.default = router;
//# sourceMappingURL=autoBid.routes.js.map