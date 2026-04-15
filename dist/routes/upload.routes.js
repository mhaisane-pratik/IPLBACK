"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const multer_1 = __importDefault(require("multer"));
const auth_1 = require("../middleware/auth");
const role_1 = require("../middleware/role");
const router = (0, express_1.Router)();
const playerUploadDir = path_1.default.join(process.cwd(), 'uploads', 'players');
const teamUploadDir = path_1.default.join(process.cwd(), 'uploads', 'teams');
fs_1.default.mkdirSync(playerUploadDir, { recursive: true });
fs_1.default.mkdirSync(teamUploadDir, { recursive: true });
const createStorage = (destination) => multer_1.default.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, destination);
    },
    filename: (_req, file, cb) => {
        const ext = path_1.default.extname(file.originalname) || '.jpg';
        const safeName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
        cb(null, safeName);
    },
});
const createUploader = (destination) => (0, multer_1.default)({
    storage: createStorage(destination),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        if (!file.mimetype.startsWith('image/')) {
            cb(new Error('Only image uploads are allowed.'));
            return;
        }
        cb(null, true);
    },
});
const playerUpload = createUploader(playerUploadDir);
const teamUpload = createUploader(teamUploadDir);
router.post('/player-photo', auth_1.authRequired, (0, role_1.requireRole)(['admin']), playerUpload.single('image'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ message: 'Image file is required.' });
    }
    const fileUrl = `${req.protocol}://${req.get('host')}/uploads/players/${req.file.filename}`;
    return res.status(201).json({ message: 'Image uploaded.', url: fileUrl });
});
router.post('/team-logo', auth_1.authRequired, (0, role_1.requireRole)(['admin']), teamUpload.single('image'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ message: 'Image file is required.' });
    }
    const fileUrl = `${req.protocol}://${req.get('host')}/uploads/teams/${req.file.filename}`;
    return res.status(201).json({ message: 'Team logo uploaded.', url: fileUrl });
});
exports.default = router;
//# sourceMappingURL=upload.routes.js.map