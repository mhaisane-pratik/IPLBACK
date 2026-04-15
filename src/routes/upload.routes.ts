import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { authRequired } from '../middleware/auth';
import { requireRole } from '../middleware/role';

const router = Router();

const playerUploadDir = path.join(process.cwd(), 'uploads', 'players');
const teamUploadDir = path.join(process.cwd(), 'uploads', 'teams');
fs.mkdirSync(playerUploadDir, { recursive: true });
fs.mkdirSync(teamUploadDir, { recursive: true });

const createStorage = (destination: string) =>
  multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, destination);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname) || '.jpg';
      const safeName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
      cb(null, safeName);
    },
  });

const createUploader = (destination: string) =>
  multer({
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

router.post(
  '/player-photo',
  authRequired,
  requireRole(['admin']),
  playerUpload.single('image'),
  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ message: 'Image file is required.' });
    }

    const fileUrl = `${req.protocol}://${req.get('host')}/uploads/players/${req.file.filename}`;
    return res.status(201).json({ message: 'Image uploaded.', url: fileUrl });
  },
);

router.post(
  '/team-logo',
  authRequired,
  requireRole(['admin']),
  teamUpload.single('image'),
  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ message: 'Image file is required.' });
    }

    const fileUrl = `${req.protocol}://${req.get('host')}/uploads/teams/${req.file.filename}`;
    return res.status(201).json({ message: 'Team logo uploaded.', url: fileUrl });
  },
);

export default router;
