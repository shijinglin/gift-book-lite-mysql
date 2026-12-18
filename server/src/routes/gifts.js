const express = require('express');
const pool = require('../db');
const { success, fail } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');
const { mapGift } = require('../utils/mappers');
const { requireAuth } = require('../utils/auth');
const { buildContent, writeLog, operatorFromReq } = require('../utils/giftLog');

const router = express.Router();

// 结构化备注字段白名单（礼品 / 关系 / 电话 / 住址 / 自定义）
const REMARK_DATA_KEYS = ['gift', 'relation', 'phone', 'address', 'custom'];
function normalizeRemarkData(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out = {};
  let has = false;
  for (const k of REMARK_DATA_KEYS) {
    if (value[k] !== undefined && value[k] !== null) {
      const v = String(value[k]).trim();
      if (v !== '') { out[k] = v; has = true; }
    }
  }
  return has ? out : null;
}

// GET /api/events/:eventId/gifts
router.get(
  '/events/:eventId/gifts',
  requireAuth('params.eventId'),
  asyncHandler(async (req, res) => {
    const [rows] = await pool.query(
      'SELECT * FROM gifts WHERE event_id = ? ORDER BY id ASC',
      [req.params.eventId]
    );
    return success(res, rows.map(mapGift));
  })
);

// POST /api/gifts  { eventId, name, amount, type, remark, remarkData }
router.post(
  '/gifts',
  requireAuth('body.eventId'),
  asyncHandler(async (req, res) => {
    const { eventId, name, amount, type, remark, remarkData } = req.body || {};
    if (!eventId) return fail(res, '缺少事项ID');
    if (!name || !String(name).trim()) return fail(res, '姓名不能为空');
    const amt = Number(amount);
    // 与前端一致：选「其他」时允许金额为 0（只送礼未送钱），负数一律拒绝
    const allowZero = type === '其他';
    if (!Number.isFinite(amt) || amt < 0 || (!allowZero && amt === 0))
      return fail(res, allowZero ? '金额不能为负数' : '请输入有效的金额');

    const rd = normalizeRemarkData(remarkData);
    const [result] = await pool.query(
      'INSERT INTO gifts (event_id, name, amount, type, remark, remark_data) VALUES (?, ?, ?, ?, ?, ?)',
      [eventId, String(name).trim(), amt, type || '现金', remark || '', rd ? JSON.stringify(rd) : null]
    );
    const [[row]] = await pool.query('SELECT * FROM gifts WHERE id = ?', [result.insertId]);
    // 写「新增」履历：记录新增内容快照与操作人，便于对账追溯（writeLog 内部吞掉异常，不阻断主流程）
    await writeLog(pool, {
      eventId,
      giftId: result.insertId,
      name: row.name,
      action: 'create',
      content: buildContent('create', null, row),
      operator: operatorFromReq(req),
    });
    return success(res, mapGift(row));
  })
);

// PUT /api/gifts/:id
router.put(
  '/gifts/:id',
  requireAuth(),
  asyncHandler(async (req, res) => {
    const { name, amount, type, remark, remarkData } = req.body || {}; // 不接收 eventId：禁止通过接口改礼金归属事项
    const [[row]] = await pool.query('SELECT * FROM gifts WHERE id = ?', [req.params.id]);
    if (!row) return fail(res, '礼金记录不存在', 404, 404);
    if (row.event_id !== req.authEventId) return fail(res, '授权事项不匹配', 403, 403);
    if (name !== undefined && !String(name).trim()) return fail(res, '姓名不能为空');

    const amt = amount !== undefined ? Number(amount) : Number(row.amount);
    // 与前端一致：选「其他」时允许金额为 0；未传 type 时沿用原记录的 type 判断
    const effectiveType = type !== undefined ? type : row.type;
    const allowZero = effectiveType === '其他';
    if (!Number.isFinite(amt) || amt < 0 || (!allowZero && amt === 0))
      return fail(res, allowZero ? '金额不能为负数' : '请输入有效的金额');

    // 未传 remarkData 时保留原值；传了但为空则清空
    let remarkDataValue;
    if (remarkData === undefined) {
      const cur = row.remark_data;
      remarkDataValue = cur == null ? null : (typeof cur === 'string' ? cur : JSON.stringify(cur));
    } else {
      const rd = normalizeRemarkData(remarkData);
      remarkDataValue = rd ? JSON.stringify(rd) : null;
    }

    await pool.query(
      `UPDATE gifts SET
         name        = COALESCE(?, name),
         amount      = ?,
         type        = COALESCE(?, type),
         remark      = COALESCE(?, remark),
         remark_data = ?
       WHERE id = ?`,
      [
        name !== undefined ? String(name).trim() : null,
        amt,
        type || null,
        remark !== undefined ? remark : null,
        remarkDataValue,
        req.params.id,
      ]
    );
    const [[updated]] = await pool.query('SELECT * FROM gifts WHERE id = ?', [req.params.id]);
    // 写「修改」履历：用修改前 row 与修改后 updated 生成「字段：旧值 → 新值」的差异描述
    await writeLog(pool, {
      eventId: row.event_id,
      giftId: req.params.id,
      name: updated.name,
      action: 'update',
      content: buildContent('update', row, updated),
      operator: operatorFromReq(req),
    });
    return success(res, mapGift(updated));
  })
);

// DELETE /api/gifts/:id
router.delete(
  '/gifts/:id',
  requireAuth(),
  asyncHandler(async (req, res) => {
    const [[row]] = await pool.query('SELECT * FROM gifts WHERE id = ?', [req.params.id]);
    if (!row) return fail(res, '礼金记录不存在', 404, 404);
    if (row.event_id !== req.authEventId) return fail(res, '授权事项不匹配', 403, 403);
    const [result] = await pool.query('DELETE FROM gifts WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) return fail(res, '礼金记录不存在', 404, 404);
    // 写「删除」履历：物理删除前用 row 生成删除内容描述，保留被删记录的信息供追溯
    await writeLog(pool, {
      eventId: row.event_id,
      giftId: req.params.id,
      name: row.name,
      action: 'delete',
      content: buildContent('delete', row, null),
      operator: operatorFromReq(req),
    });
    return success(res, null, '已删除');
  })
);

module.exports = router;
