"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const dotenv_1 = __importDefault(require("dotenv"));
const http_1 = __importDefault(require("http"));
const path_1 = __importDefault(require("path"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const socket_io_1 = require("socket.io");
const db_1 = __importDefault(require("./config/db"));
const auth_routes_1 = __importDefault(require("./routes/auth.routes"));
const teams_routes_1 = __importDefault(require("./routes/teams.routes"));
const players_routes_1 = __importDefault(require("./routes/players.routes"));
const analytics_routes_1 = __importDefault(require("./routes/analytics.routes"));
const auction_routes_1 = __importDefault(require("./routes/auction.routes"));
const upload_routes_1 = __importDefault(require("./routes/upload.routes"));
const chat_routes_1 = __importDefault(require("./routes/chat.routes"));
const autoBid_routes_1 = __importDefault(require("./routes/autoBid.routes"));
const auctionEngine_1 = __importDefault(require("./utils/auctionEngine"));
dotenv_1.default.config();
const app = (0, express_1.default)();
const port = Number(process.env.PORT || 5000);
const server = http_1.default.createServer(app);
const io = new socket_io_1.Server(server, {
    cors: {
        origin: ['http://localhost:5173'],
        credentials: true,
    },
});
const auctionEngine = new auctionEngine_1.default(io);
app.use((0, cors_1.default)({
    origin: ['http://localhost:5173'],
    credentials: true,
}));
app.use(express_1.default.json());
app.use('/uploads', express_1.default.static(path_1.default.join(process.cwd(), 'uploads')));
app.get('/api/health', (_req, res) => {
    res.status(200).json({ message: 'Server is running.' });
});
app.use('/api/auth', auth_routes_1.default);
app.use('/api/teams', teams_routes_1.default);
app.use('/api/players', players_routes_1.default);
app.use('/api/analytics', analytics_routes_1.default);
app.use('/api/auction', (0, auction_routes_1.default)(auctionEngine));
app.use('/api/uploads', upload_routes_1.default);
app.use('/api/chat', chat_routes_1.default);
app.use('/api/auto-bid', autoBid_routes_1.default);
io.on('connection', (socket) => {
    socket.emit('auction:state', auctionEngine.getState());
    socket.on('auction:bid', async (payload) => {
        try {
            let userId;
            if (payload?.token) {
                const decoded = jsonwebtoken_1.default.verify(payload.token, process.env.JWT_SECRET || 'dev_secret');
                userId = decoded.id;
            }
            await auctionEngine.placeBid(Number(payload.teamId), Number(payload.amount), userId);
        }
        catch (error) {
            socket.emit('auction:error', { message: error?.message || 'Unable to place bid.' });
        }
    });
    socket.on('chat:join', async (payload) => {
        try {
            if (!payload?.token) {
                socket.emit('chat:error', { message: 'Missing auth token for chat join.' });
                return;
            }
            const decoded = jsonwebtoken_1.default.verify(payload.token, process.env.JWT_SECRET || 'dev_secret');
            const roomId = payload.roomId || 'auction-main';
            socket.data.user = decoded;
            socket.join(roomId);
            socket.emit('chat:joined', { roomId });
        }
        catch {
            socket.emit('chat:error', { message: 'Invalid token for chat join.' });
        }
    });
    socket.on('chat:send', async (payload) => {
        try {
            const message = (payload?.message || '').trim();
            if (!message) {
                socket.emit('chat:error', { message: 'Message cannot be empty.' });
                return;
            }
            let user = socket.data.user;
            if (!user && payload?.token) {
                const decoded = jsonwebtoken_1.default.verify(payload.token, process.env.JWT_SECRET || 'dev_secret');
                user = decoded;
            }
            if (!user) {
                socket.emit('chat:error', { message: 'Unauthorized chat request.' });
                return;
            }
            const roomId = payload.roomId || 'auction-main';
            await db_1.default.query('INSERT INTO chat_messages (room_id, user_id, message) VALUES (?, ?, ?)', [
                roomId,
                user.id,
                message,
            ]);
            const [rows] = await db_1.default.query('SELECT id, name, role FROM users WHERE id = ? LIMIT 1', [user.id]);
            const sender = rows[0];
            io.to(roomId).emit('chat:message', {
                roomId,
                message,
                userId: user.id,
                userName: sender?.name || 'Unknown',
                userRole: sender?.role || 'team_owner',
                createdAt: new Date().toISOString(),
            });
        }
        catch {
            socket.emit('chat:error', { message: 'Failed to send message.' });
        }
    });
});
server.listen(port, () => {
    // eslint-disable-next-line no-console
    console.log(`Server listening on http://localhost:${port}`);
});
//# sourceMappingURL=index.js.map