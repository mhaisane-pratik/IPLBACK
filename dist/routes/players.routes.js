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
const createPlayerSchema = zod_1.z.object({
    name: zod_1.z.string().min(2).max(120),
    role: zod_1.z.enum(['batsman', 'bowler', 'all_rounder', 'wicket_keeper']),
    basePrice: zod_1.z.number().min(0.1).max(50),
    photoUrl: zod_1.z.string().url().optional().or(zod_1.z.literal('')),
    nationality: zod_1.z.string().min(2).max(60).optional(),
    rating: zod_1.z.number().min(0).max(10).optional(),
});
router.get('/categories', auth_1.authRequired, async (_req, res) => {
    try {
        const [rows] = await db_1.default.query(`SELECT role, COUNT(*) AS total
       FROM players
       GROUP BY role
       ORDER BY role ASC`);
        return res.status(200).json({ categories: rows });
    }
    catch (error) {
        return res.status(500).json({ message: 'Failed to fetch categories.', error });
    }
});
router.get('/', auth_1.authRequired, async (req, res) => {
    const roleFilter = req.query.role;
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
        const [rows] = hasRoleFilter ? await db_1.default.query(query, [roleFilter]) : await db_1.default.query(query);
        return res.status(200).json({ players: rows });
    }
    catch (error) {
        return res.status(500).json({ message: 'Failed to fetch players.', error });
    }
});
router.post('/', auth_1.authRequired, (0, role_1.requireRole)(['admin']), async (req, res) => {
    const parsed = createPlayerSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ message: 'Invalid input.', errors: parsed.error.flatten() });
    }
    const { name, role, basePrice, photoUrl, nationality, rating } = parsed.data;
    const addedByUserId = req.user?.id || null;
    try {
        const [result] = await db_1.default.query(`INSERT INTO players (name, role, base_price, photo_url, added_by_user_id, nationality, rating)
       VALUES (?, ?, ?, ?, ?, ?, ?)`, [name, role, basePrice, photoUrl || null, addedByUserId, nationality || 'India', rating || 0]);
        return res.status(201).json({ message: 'Player created.', playerId: result.insertId });
    }
    catch (error) {
        return res.status(500).json({ message: 'Failed to create player.', error });
    }
});
router.put('/:id', auth_1.authRequired, (0, role_1.requireRole)(['admin']), async (req, res) => {
    const parsed = createPlayerSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ message: 'Invalid input.', errors: parsed.error.flatten() });
    }
    const playerId = Number(req.params.id);
    const { name, role, basePrice, photoUrl, nationality, rating } = parsed.data;
    try {
        await db_1.default.query(`UPDATE players
       SET name = ?, role = ?, base_price = ?, photo_url = ?, nationality = ?, rating = ?
       WHERE id = ?`, [name, role, basePrice, photoUrl || null, nationality || 'India', rating || 0, playerId]);
        return res.status(200).json({ message: 'Player updated.' });
    }
    catch (error) {
        return res.status(500).json({ message: 'Failed to update player.', error });
    }
});
router.delete('/:id', auth_1.authRequired, (0, role_1.requireRole)(['admin']), async (req, res) => {
    const playerId = Number(req.params.id);
    try {
        await db_1.default.query('DELETE FROM players WHERE id = ?', [playerId]);
        return res.status(200).json({ message: 'Player deleted.' });
    }
    catch (error) {
        return res.status(500).json({ message: 'Failed to delete player.', error });
    }
});
exports.default = router;
//# sourceMappingURL=players.routes.js.map