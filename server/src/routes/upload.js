const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const config = require('../config');
const { success, fail } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth } = require('../utils/auth');

const router = express.Router();

const uploadDir = path.join(__dirname, '..', '..', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    const prefix = req.uploadPrefix || 'file';
    const unique = `${prefix}-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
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

function handleUpload(req, res) {
  if (!req.file) return fail(res, '未收到文件');
  const base = config.publicBaseUrl || `${req.protocol}://${req.get('host')}`;
  const url = `${base}/uploads/${req.file.filename}`;
  return success(res, { url, filename: req.file.filename });
}

function withUpload(prefix) {
  return (req, res, next) => {
    req.uploadPrefix = prefix;
    upload.single('file')(req, res, (err) => {
      if (err) return fail(res, err.message || '上传失败');
      next();
    });
  };
}

// POST /api/upload/background  表单字段: file  （礼簿背景图）—— 先鉴权再接收文件，未授权不消耗磁盘
router.post('/background', requireAuth(), withUpload('bg'), asyncHandler(handleUpload));

// POST /api/upload/qr  表单字段: file  （副屏收款二维码）—— 先鉴权再接收文件
router.post('/qr', requireAuth(), withUpload('qr'), asyncHandler(handleUpload));

module.exports = router;
