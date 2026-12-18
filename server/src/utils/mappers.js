// 数据库行 -> 前端约定的对象（下划线转驼峰、时间转 ISO 字符串、JSON 列解析为对象）

/**
 * 解析 JSON 列：mysql2 通常已把 JSON 列解析为对象，这里兼容字符串 / null / 非法 JSON，统一回退到 fallback。
 * 只接受 plain object（拒绝数组、原始值），保证 remarkData / guestConfig 始终是对象或 fallback。
 */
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

// 事项映射：软删除字段 is_deleted / deleted_at 不在此处暴露给前端（列表 / 详情已在 SQL 层过滤）
function mapEvent(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    style: row.style,
    createdAt: toISO(row.created_at),
    updatedAt: toISO(row.updated_at),
  };
}

// 礼金映射：updatedAt 供副屏「最后被修改的人」排序，必须透传；remarkData 为结构化备注（礼品 / 关系 / 电话 / 住址 / 自定义）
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

module.exports = { mapEvent, mapGift, mapSettings, toISO, parseJson };
