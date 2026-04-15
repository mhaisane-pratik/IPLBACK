import { Router } from 'express';
import pool from '../config/db';
import { authRequired } from '../middleware/auth';

const router = Router();

router.get('/messages', authRequired, async (req, res) => {
  const roomId = String(req.query.roomId || 'auction-main');

  try {
    const [rows] = await pool.query(
      `SELECT cm.id, cm.room_id, cm.message, cm.created_at, u.id AS user_id, u.name AS user_name, u.role AS user_role
       FROM chat_messages cm
       JOIN users u ON u.id = cm.user_id
       WHERE cm.room_id = ?
       ORDER BY cm.id DESC
       LIMIT 100`,
      [roomId],
    );

    return res.status(200).json({ messages: rows });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load chat history.', error });
  }
});

export default router;
