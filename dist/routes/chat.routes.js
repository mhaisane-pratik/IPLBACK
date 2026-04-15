"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const db_1 = __importDefault(require("../config/db"));
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
router.get('/messages', auth_1.authRequired, async (req, res) => {
    const roomId = String(req.query.roomId || 'auction-main');
    try {
        const [rows] = await db_1.default.query(`SELECT cm.id, cm.room_id, cm.message, cm.created_at, u.id AS user_id, u.name AS user_name, u.role AS user_role
       FROM chat_messages cm
       JOIN users u ON u.id = cm.user_id
       WHERE cm.room_id = ?
       ORDER BY cm.id DESC
       LIMIT 100`, [roomId]);
        return res.status(200).json({ messages: rows });
    }
    catch (error) {
        return res.status(500).json({ message: 'Failed to load chat history.', error });
    }
});
exports.default = router;
//# sourceMappingURL=chat.routes.js.map