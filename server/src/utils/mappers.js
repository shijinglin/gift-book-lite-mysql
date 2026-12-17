// 数据库行 -> 前端约定的对象（驼峰字段、时间转 ISO 字符串）

// mysql2 对 JSON 列通常已自动解析为对象；兼容字符串与 null 的情况
function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function toISO(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function mapEvent(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    passwordHash: row.password_hash,
    style: row.style,
    createdAt: toISO(row.created_at),
    updatedAt: toISO(row.updated_at),
  };
}

function mapGift(row) {
  if (!row) return null;
  return {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    amount: Number(row.amount) || 0,
    type: row.type,
    remark: row.remark || '',
    remarkData: parseJson(row.remark_data, {}),
    createdAt: toISO(row.created_at),
    updatedAt: toISO(row.updated_at),
  };
}

function mapSettings(row) {
  if (!row) return null;
  return {
    eventId: row.event_id,
    displayCount: row.display_count,
    fontName: row.font_name,
    fontLabel: row.font_label,
    fontAmount: row.font_amount,
    background: row.background || null,
    guestConfig: parseJson(row.guest_config, {}),
  };
}

module.exports = { mapEvent, mapGift, mapSettings, toISO };
