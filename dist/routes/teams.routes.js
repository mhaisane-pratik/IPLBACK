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
const teamSchema = zod_1.z.object({
    name: zod_1.z.string().min(2).max(120),
    shortCode: zod_1.z.string().min(2).max(10),
    logoUrl: zod_1.z.string().url().optional().or(zod_1.z.literal('')),
    ownerUserId: zod_1.z.number().int().optional(),
    purseTotal: zod_1.z.number().min(1).max(200),
});
router.get('/owners', auth_1.authRequired, (0, role_1.requireRole)(['admin']), async (_req, res) => {
    try {
        const [rows] = await db_1.default.query("SELECT id, name, email FROM users WHERE role = 'team_owner' ORDER BY name ASC");
        return res.status(200).json({ owners: rows });
    }
    catch (error) {
        return res.status(500).json({ message: 'Failed to fetch team owners.', error });
    }
});
router.get('/', auth_1.authRequired, async (_req, res) => {
    try {
        const [rows] = await db_1.default.query(`SELECT t.id, t.name, t.short_code, t.logo_url, t.owner_user_id, u.name AS owner_name, t.purse_total, t.purse_remaining,
              COUNT(ps.id) AS squad_count
       FROM teams t
       LEFT JOIN users u ON u.id = t.owner_user_id
       LEFT JOIN player_sales ps ON ps.team_id = t.id AND ps.sale_status = 'sold'
       GROUP BY t.id
       ORDER BY t.id ASC`);
        return res.status(200).json({ teams: rows });
    }
    catch (error) {
        return res.status(500).json({ message: 'Failed to fetch teams.', error });
    }
});
router.post('/', auth_1.authRequired, (0, role_1.requireRole)(['admin']), async (req, res) => {
    const parsed = teamSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ message: 'Invalid input.', errors: parsed.error.flatten() });
    }
    const { name, shortCode, logoUrl, ownerUserId, purseTotal } = parsed.data;
    try {
        const [result] = await db_1.default.query(`INSERT INTO teams (name, short_code, logo_url, owner_user_id, purse_total, purse_remaining)
       VALUES (?, ?, ?, ?, ?, ?)`, [name, shortCode.toUpperCase(), logoUrl || null, ownerUserId || null, purseTotal, purseTotal]);
        return res.status(201).json({ message: 'Team created.', teamId: result.insertId });
    }
    catch (error) {
        return res.status(500).json({ message: 'Failed to create team.', error });
    }
});
exports.default = router;
//# sourceMappingURL=teams.routes.js.map