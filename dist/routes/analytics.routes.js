"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const db_1 = __importDefault(require("../config/db"));
const auth_1 = require("../middleware/auth");
const role_1 = require("../middleware/role");
const router = (0, express_1.Router)();
router.get('/dashboard', auth_1.authRequired, (0, role_1.requireRole)(['admin']), async (_req, res) => {
    try {
        const [soldRows] = await db_1.default.query("SELECT COUNT(*) AS sold_count FROM players WHERE status = 'sold'");
        const [unsoldRows] = await db_1.default.query("SELECT COUNT(*) AS unsold_count FROM players WHERE status = 'unsold'");
        const [spendRows] = await db_1.default.query(`SELECT t.name, ROUND((t.purse_total - t.purse_remaining), 2) AS spent
       FROM teams t ORDER BY spent DESC`);
        const [historyRows] = await db_1.default.query(`SELECT ps.id, p.name AS player_name, t.name AS team_name, ps.sold_price, ps.sale_status, ps.sold_at
       FROM player_sales ps
       LEFT JOIN players p ON p.id = ps.player_id
       LEFT JOIN teams t ON t.id = ps.team_id
       ORDER BY ps.id DESC
       LIMIT 50`);
        return res.status(200).json({
            soldCount: soldRows[0].sold_count,
            unsoldCount: unsoldRows[0].unsold_count,
            teamSpend: spendRows,
            recentSales: historyRows,
        });
    }
    catch (error) {
        return res.status(500).json({ message: 'Failed to fetch analytics.', error });
    }
});
exports.default = router;
//# sourceMappingURL=analytics.routes.js.map