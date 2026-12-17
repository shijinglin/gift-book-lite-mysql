const express = require('express');
const pool = require('../db');
const { success, fail } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');
const { mapGift } = require('../utils/mappers');

const router = express.Router();

// GET /api/events/:eventId/gifts
router.get(
  '/events/:eventId/gifts',
  asyncHandler(async (req, res) => {
    const [rows] = await pool.query(
      'SELECT * FROM gifts WHERE event_id = ? ORDER BY id ASC',
      [req.params.eventId]
    );
    return success(res, rows.map(mapGift));
  })
);

// POST /api/gifts  { eventId, name, amount, type, remark }
router.post(
  '/gifts',
  asyncHandler(async (req, res) => {
    const { eventId, name, amount, type, remark } = req.body || {};
    if (!eventId) return fail(res, '缺少事项ID');
    if (!name || !String(name).trim()) return fail(res, '姓名不能为空');
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) return fail(res, '请输入有效的金额');

    const [result] = await pool.query(
      'INSERT INTO gifts (event_id, name, amount, type, remark) VALUES (?, ?, ?, ?, ?)',
      [eventId, String(name).trim(), amt, type || '现金', remark || '']
    );
    const [[row]] = await pool.query('SELECT * FROM gifts WHERE id = ?', [result.insertId]);
    return success(res, mapGift(row));
  })
);

// PUT /api/gifts/:id
router.put(
  '/gifts/:id',
  asyncHandler(async (req, res) => {
    const { name, amount, type, remark, eventId } = req.body || {};
    const [[row]] = await pool.query('SELECT * FROM gifts WHERE id = ?', [req.params.id]);
    if (!row) return fail(res, '礼金记录不存在', 404, 404);
    if (name !== undefined && !String(name).trim()) return fail(res, '姓名不能为空');

    const amt = amount !== undefined ? Number(amount) : Number(row.amount);
    if (!Number.isFinite(amt) || amt <= 0) return fail(res, '请输入有效的金额');

    await pool.query(
      `UPDATE gifts SET
         name     = COALESCE(?, name),
         amount   = ?,
         type     = COALESCE(?, type),
         remark   = COALESCE(?, remark),
         event_id = COALESCE(?, event_id)
       WHERE id = ?`,
      [
        name !== undefined ? String(name).trim() : null,
        amt,
        type || null,
        remark !== undefined ? remark : null,
        eventId || null,
        req.params.id,
      ]
    );
    const [[updated]] = await pool.query('SELECT * FROM gifts WHERE id = ?', [req.params.id]);
    return success(res, mapGift(updated));
  })
);

// DELETE /api/gifts/:id
router.delete(
  '/gifts/:id',
  asyncHandler(async (req, res) => {
    const [result] = await pool.query('DELETE FROM gifts WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return fail(res, '礼金记录不存在', 404, 404);
    return success(res, null, '已删除');
  })
);

module.exports = router;
