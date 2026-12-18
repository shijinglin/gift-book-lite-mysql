const express = require('express');
const pool = require('../db');
const { success, fail } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');
const { mapSettings } = require('../utils/mappers');
const { requireAuth } = require('../utils/auth');

const router = express.Router();

function normalizeFont(value, fallback) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : fallback;
}

// 副屏配置白名单（脱敏开关 / 收款二维码 / 自定义文字 / 布局）
function normalizeGuestConfig(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out = {};
  let has = false;
  for (const k of ['hidePrivacy', 'qrAlipay', 'qrWechat', 'guestText', 'layout']) {
    if (value[k] !== undefined && value[k] !== null) { out[k] = value[k]; has = true; }
  }
  return has ? out : null;
}

// GET /api/events/:eventId/settings  -> 无记录时 data 为 null
router.get(
  '/events/:eventId/settings',
  requireAuth('params.eventId'),
  asyncHandler(async (req, res) => {
    const [[row]] = await pool.query('SELECT * FROM settings WHERE event_id = ?', [
      req.params.eventId,
    ]);
    return success(res, mapSettings(row));
  })
);

// PUT /api/events/:eventId/settings  { displayCount, fontName, fontLabel, fontAmount, background, guestConfig }
router.put(
  '/events/:eventId/settings',
  requireAuth('params.eventId'),
  asyncHandler(async (req, res) => {
    const { displayCount, fontName, fontLabel, fontAmount, background, guestConfig } = req.body || {};

    // 已软删除的事项视为不存在，不允许保存其设置
    const [[event]] = await pool.query('SELECT id FROM events WHERE id = ? AND is_deleted = 0', [req.params.eventId]);
    if (!event) return fail(res, '事项不存在', 404, 404);

    const display = Math.max(1, Math.min(24, Number(displayCount) || 12));
    const fn = normalizeFont(fontName, { family: 'KaiTi', size: 22, color: '#333333' });
    const fl = normalizeFont(fontLabel, { family: 'SimSun', size: 26, color: '#cc0000' });
    const fa = normalizeFont(fontAmount, { family: 'KaiTi', size: 22, color: '#333333' });
    const gc = normalizeGuestConfig(guestConfig);

    await pool.query(
      `INSERT INTO settings (event_id, display_count, font_name, font_label, font_amount, background, guest_config)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         display_count = VALUES(display_count),
         font_name     = VALUES(font_name),
         font_label    = VALUES(font_label),
         font_amount   = VALUES(font_amount),
         background    = VALUES(background),
         guest_config  = VALUES(guest_config)`,
      [
        req.params.eventId,
        display,
        JSON.stringify(fn),
        JSON.stringify(fl),
        JSON.stringify(fa),
        background || null,
        gc ? JSON.stringify(gc) : null,
      ]
    );

    const [[row]] = await pool.query('SELECT * FROM settings WHERE event_id = ?', [
      req.params.eventId,
    ]);
    return success(res, mapSettings(row));
  })
);

module.exports = router;
