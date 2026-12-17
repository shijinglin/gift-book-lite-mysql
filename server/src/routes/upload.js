const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const config = require('../config');
const { success, fail } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

const uploadDir = path.join(__dirname, '..', '..', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    const unique = `bg-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    if (/^image\//.test(file.mimetype)) cb(null, true);
    else cb(new Error('仅支持图片文件'));
  },
});

// POST /api/upload/background  表单字段: file
router.post(
  '/background',
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) return fail(res, err.message || '上传失败');
      next();
    });
  },
  asyncHandler(async (req, res) => {
    if (!req.file) return fail(res, '未收到文件');
    const base = config.publicBaseUrl || `${req.protocol}://${req.get('host')}`;
    const url = `${base}/uploads/${req.file.filename}`;
    return success(res, { url, filename: req.file.filename });
  })
);

module.exports = router;
