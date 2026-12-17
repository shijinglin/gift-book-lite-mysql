// 数据库行 -> 前端约定的对象（驼峰字段、时间转 ISO 字符串）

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
  };
}

module.exports = { mapEvent, mapGift, mapSettings, toISO };
