"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("../config/db"));
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
const registerSchema = zod_1.z.object({
    name: zod_1.z.string().min(2).max(100),
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(6),
    role: zod_1.z.enum(['admin', 'team_owner']),
});
const loginSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(6),
});
router.post('/register', async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ message: 'Invalid input.', errors: parsed.error.flatten() });
    }
    const { name, email, password, role } = parsed.data;
    try {
        const [existingRows] = await db_1.default.query('SELECT id FROM users WHERE email = ?', [email]);
        if (existingRows.length > 0) {
            return res.status(409).json({ message: 'Email already exists.' });
        }
        const passwordHash = await bcryptjs_1.default.hash(password, 10);
        const [result] = await db_1.default.query('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)', [name, email, passwordHash, role]);
        const userId = result.insertId;
        const token = jsonwebtoken_1.default.sign({ id: userId, email, role }, process.env.JWT_SECRET || 'dev_secret', { expiresIn: '8h' });
        return res.status(201).json({
            message: 'Registration successful.',
            token,
            user: { id: userId, name, email, role },
        });
    }
    catch (error) {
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
        const [rows] = await db_1.default.query('SELECT id, name, email, role, password_hash FROM users WHERE email = ? LIMIT 1', [email]);
        if (rows.length === 0) {
            return res.status(401).json({ message: 'Invalid credentials.' });
        }
        const user = rows[0];
        const passwordOk = await bcryptjs_1.default.compare(password, user.password_hash);
        if (!passwordOk) {
            return res.status(401).json({ message: 'Invalid credentials.' });
        }
        const token = jsonwebtoken_1.default.sign({ id: user.id, email: user.email, role: user.role }, process.env.JWT_SECRET || 'dev_secret', { expiresIn: '8h' });
        return res.status(200).json({
            message: 'Login successful.',
            token,
            user: { id: user.id, name: user.name, email: user.email, role: user.role },
        });
    }
    catch (error) {
        return res.status(500).json({ message: 'Login failed.', error });
    }
});
router.get('/me', auth_1.authRequired, async (req, res) => {
    try {
        const userId = req.user?.id;
        if (!userId) {
            return res.status(401).json({ message: 'Unauthorized.' });
        }
        const [rows] = await db_1.default.query('SELECT id, name, email, role, created_at FROM users WHERE id = ? LIMIT 1', [userId]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'User not found.' });
        }
        return res.status(200).json({ user: rows[0] });
    }
    catch (error) {
        return res.status(500).json({ message: 'Unable to fetch user profile.', error });
    }
});
exports.default = router;
//# sourceMappingURL=auth.routes.js.map