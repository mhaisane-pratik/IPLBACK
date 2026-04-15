import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import http from 'http';
import path from 'path';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import pool from './config/db';
import authRoutes from './routes/auth.routes';
import teamRoutes from './routes/teams.routes';
import playerRoutes from './routes/players.routes';
import analyticsRoutes from './routes/analytics.routes';
import createAuctionRouter from './routes/auction.routes';
import uploadRoutes from './routes/upload.routes';
import chatRoutes from './routes/chat.routes';
import autoBidRoutes from './routes/autoBid.routes';
import AuctionEngine from './utils/auctionEngine';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 5000);
const server = http.createServer(app);
const defaultAllowedOrigins = ['http://localhost:5173', 'https://iplfront.vercel.app'];
const configuredOrigins = process.env.CORS_ORIGIN || process.env.CLIENT_URL || defaultAllowedOrigins.join(',');
const allowedOrigins = configuredOrigins
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    credentials: true,
  },
});
const auctionEngine = new AuctionEngine(io);

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);
app.use(express.json());
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

app.get('/api/health', (_req, res) => {
  res.status(200).json({ message: 'Server is running.' });
});

app.use('/api/auth', authRoutes);
app.use('/api/teams', teamRoutes);
app.use('/api/players', playerRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/auction', createAuctionRouter(auctionEngine));
app.use('/api/uploads', uploadRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/auto-bid', autoBidRoutes);

io.on('connection', (socket) => {
  socket.emit('auction:state', auctionEngine.getState());

  socket.on('auction:bid', async (payload: { teamId: number; amount: number; token?: string }) => {
    try {
      let userId: number | undefined;

      if (payload?.token) {
        const decoded = jwt.verify(
          payload.token,
          process.env.JWT_SECRET || 'dev_secret',
        ) as Express.UserPayload;
        userId = decoded.id;
      }

      await auctionEngine.placeBid(Number(payload.teamId), Number(payload.amount), userId);
    } catch (error: any) {
      socket.emit('auction:error', { message: error?.message || 'Unable to place bid.' });
    }
  });

  socket.on('chat:join', async (payload: { roomId?: string; token?: string }) => {
    try {
      if (!payload?.token) {
        socket.emit('chat:error', { message: 'Missing auth token for chat join.' });
        return;
      }

      const decoded = jwt.verify(
        payload.token,
        process.env.JWT_SECRET || 'dev_secret',
      ) as Express.UserPayload;

      const roomId = payload.roomId || 'auction-main';
      socket.data.user = decoded;
      socket.join(roomId);
      socket.emit('chat:joined', { roomId });
    } catch {
      socket.emit('chat:error', { message: 'Invalid token for chat join.' });
    }
  });

  socket.on('chat:send', async (payload: { roomId?: string; message?: string; token?: string }) => {
    try {
      const message = (payload?.message || '').trim();
      if (!message) {
        socket.emit('chat:error', { message: 'Message cannot be empty.' });
        return;
      }

      let user = socket.data.user as Express.UserPayload | undefined;

      if (!user && payload?.token) {
        const decoded = jwt.verify(
          payload.token,
          process.env.JWT_SECRET || 'dev_secret',
        ) as Express.UserPayload;
        user = decoded;
      }

      if (!user) {
        socket.emit('chat:error', { message: 'Unauthorized chat request.' });
        return;
      }

      const roomId = payload.roomId || 'auction-main';

      await pool.query('INSERT INTO chat_messages (room_id, user_id, message) VALUES (?, ?, ?)', [
        roomId,
        user.id,
        message,
      ]);

      const [rows] = await pool.query('SELECT id, name, role FROM users WHERE id = ? LIMIT 1', [user.id]);
      const sender = (rows as any[])[0];

      io.to(roomId).emit('chat:message', {
        roomId,
        message,
        userId: user.id,
        userName: sender?.name || 'Unknown',
        userRole: sender?.role || 'team_owner',
        createdAt: new Date().toISOString(),
      });
    } catch {
      socket.emit('chat:error', { message: 'Failed to send message.' });
    }
  });
});

server.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`Server listening on port ${port}`);
});
