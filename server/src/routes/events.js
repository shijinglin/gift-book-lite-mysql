const express = require('express');
const pool = require('../db');
const { success, fail } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');
const { mapEvent } = require('../utils/mappers');
const { requireAuth, issueToken } = require('../utils/auth');

const router = express.Router();

const normalizeStyle = (style) =>
  style === 'solemn' || style === 'gray' ? 'solemn' : 'festive';

// GET /api/events —— 仅返回未软删除的事项（WHERE is_deleted = 0）
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const [rows] = await pool.query('SELECT * FROM events WHERE is_deleted = 0 ORDER BY id ASC');
    return success(res, rows.map(mapEvent));
  })
);

// GET /api/events/:id —— 已软删除的事项按不存在处理
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const [[row]] = await pool.query('SELECT * FROM events WHERE id = ? AND is_deleted = 0', [req.params.id]);
    if (!row) return fail(res, '事项不存在', 404, 404);
    return success(res, mapEvent(row));
  })
);

// POST /api/events/:id/verify  { passwordHash } -> 校验管理密码，成功后签发访问 token；已软删除事项不可再解锁
router.post(
  '/:id/verify',
  asyncHandler(async (req, res) => {
    const { passwordHash } = req.body || {};
    const [[row]] = await pool.query(
      'SELECT password_hash FROM events WHERE id = ? AND is_deleted = 0',
      [req.params.id]
    );
    if (!row) return fail(res, '事项不存在', 404, 404);
    if (!passwordHash || passwordHash !== row.password_hash) return fail(res, '密码错误');
    const { token, expireAt } = issueToken(Number(req.params.id));
    return success(res, { token, expireAt });
  })
);

// POST /api/events  { name, passwordHash, style }
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name, passwordHash, style } = req.body || {};
    if (!name || !String(name).trim()) return fail(res, '事项名称不能为空');
    if (!passwordHash) return fail(res, '请设置管理密码');

    const [result] = await pool.query(
      'INSERT INTO events (name, password_hash, style) VALUES (?, ?, ?)',
      [String(name).trim(), passwordHash, normalizeStyle(style)]
    );
    const [[row]] = await pool.query('SELECT * FROM events WHERE id = ? AND is_deleted = 0', [result.insertId]);
    return success(res, mapEvent(row));
  })
);

// PUT /api/events/:id —— 已软删除的事项不可更新（SQL 带 is_deleted = 0）
router.put(
  '/:id',
  requireAuth('params.id'),
  asyncHandler(async (req, res) => {
    const { name, passwordHash, style } = req.body || {};
    const [[row]] = await pool.query('SELECT * FROM events WHERE id = ? AND is_deleted = 0', [req.params.id]);
    if (!row) return fail(res, '事项不存在', 404, 404);
    if (name !== undefined && !String(name).trim()) return fail(res, '事项名称不能为空');

    const finalName = name !== undefined ? String(name).trim() : row.name;
    const finalStyle = style !== undefined ? normalizeStyle(style) : row.style;
    const finalHash = passwordHash || row.password_hash;

    await pool.query(
      'UPDATE events SET name = ?, password_hash = ?, style = ? WHERE id = ? AND is_deleted = 0',
      [finalName, finalHash, finalStyle, req.params.id]
    );
    const [[updated]] = await pool.query('SELECT * FROM events WHERE id = ? AND is_deleted = 0', [req.params.id]);
    return success(res, mapEvent(updated));
  })
);

// DELETE /api/events/:id （软删除：置 is_deleted=1、记 deleted_at；不物理删行，故外键 ON DELETE CASCADE 不触发，礼金 / 设置 / 履历数据全部保留）
router.delete(
  '/:id',
  requireAuth('params.id'),
  asyncHandler(async (req, res) => {
    const [result] = await pool.query(
      'UPDATE events SET is_deleted = 1, deleted_at = NOW() WHERE id = ? AND is_deleted = 0',
      [req.params.id]
    );
    if (result.affectedRows === 0) return fail(res, '事项不存在或已删除', 404, 404);
    return success(res, null, '已删除（数据保留，可由管理员恢复）');
  })
);

module.exports = router;
