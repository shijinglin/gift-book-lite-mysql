const express = require('express');
const pool = require('../db');
const { success } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth } = require('../utils/auth');
const { toISO } = require('../utils/mappers');

const router = express.Router();

// 礼金修改履历查询路由：返回某事项的增 / 删 / 改记录（最新在前），供前端「修改履历」弹窗 / 导出展示
// GET /api/events/:eventId/logs
//   - 按 id 倒序等价于时间倒序；LIMIT 500 防止大事项响应过大
//   - 字段做驼峰映射（gift_id -> giftId）、时间转 ISO 字符串
router.get(
  '/events/:eventId/logs',
  requireAuth('params.eventId'),
  asyncHandler(async (req, res) => {
    const [rows] = await pool.query(
      'SELECT id, event_id, gift_id, name, action, content, operator, created_at FROM gift_logs WHERE event_id = ? ORDER BY id DESC LIMIT 500',
      [req.params.eventId]
    );
    return success(
      res,
      rows.map((r) => ({
        id: r.id,
        giftId: r.gift_id,
        time: toISO(r.created_at),
        name: r.name,
        action: r.action,
        content: r.content,
        operator: r.operator,
      }))
    );
  })
);

module.exports = router;
