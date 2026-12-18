// 礼金修改履历工具：把增/删/改操作转成可读的「把什么修改成什么」描述，并写入 gift_logs
const { parseJson } = require('./mappers');

// 统一比较维度（label 用于展示，key 取快照里的字段）
const FIELDS = [
  { key: 'name', label: '姓名' },
  { key: 'amount', label: '金额' },
  { key: 'type', label: '收款方式' },
  { key: 'gift', label: '礼品' },
  { key: 'relation', label: '关系' },
  { key: 'phone', label: '电话' },
  { key: 'address', label: '住址' },
  { key: 'remark', label: '备注' },
];

/**
 * 把礼金对象归一化为履历比较用的「快照」
 * 兼容两种入参：后端原始行（snake_case，remark_data 可能是字符串 / 对象）与前端 mapGift 映射对象（camelCase 的 remarkData）
 * @param {object|null} g 礼金行或映射对象
 * @returns {object|null} 统一字段的快照；g 为空返回 null
 */
function toSnapshot(g) {
  if (!g) return null;
  const rd = parseJson(g.remarkData != null ? g.remarkData : g.remark_data, {});
  return {
    name: (g.name || '').toString().trim(),
    amount: Number(g.amount) || 0,
    type: (g.type || '').toString(),
    gift: (rd.gift || '').toString().trim(),
    relation: (rd.relation || '').toString().trim(),
    phone: (rd.phone || '').toString().trim(),
    address: (rd.address || '').toString().trim(),
    remark: (g.remark || rd.custom || '').toString().trim(),
  };
}

function fmtAmount(n) {
  return `¥${Number(n || 0).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`;
}

function fmtValue(key, v) {
  if (key === 'amount') return fmtAmount(v);
  const s = (v == null ? '' : String(v)).trim();
  return s || '（空）';
}

// 逐字段比较两个快照，输出「字段：旧值 → 新值」的可读变更列表（金额按数值比，其余按字符串比）
function diffSnapshots(oldSnap, newSnap) {
  const changes = [];
  for (const { key, label } of FIELDS) {
    const a = oldSnap ? oldSnap[key] : '';
    const b = newSnap ? newSnap[key] : '';
    // 金额按数值比较，其余按字符串
    const equal = key === 'amount' ? Number(a) === Number(b) : String(a) === String(b);
    if (!equal) changes.push(`${label}：${fmtValue(key, a)} → ${fmtValue(key, b)}`);
  }
  return changes;
}

// 生成「新增：…」「删除：…」的主体描述（不含 diff）
function describeSnap(snap) {
  const parts = [`姓名 ${snap.name}`, `金额 ${fmtAmount(snap.amount)}`, `收款方式 ${snap.type || '—'}`];
  if (snap.gift) parts.push(`礼品 ${snap.gift}`);
  if (snap.relation) parts.push(`关系 ${snap.relation}`);
  if (snap.remark) parts.push(`备注 ${snap.remark}`);
  return parts.join('，');
}

/**
 * 构建修改内容描述
 * @param {'create'|'update'|'delete'} action
 * @param {object|null} oldGift 修改前的礼金（update/delete 必传）
 * @param {object|null} newGift 修改后的礼金（create/update 必传）
 * @returns {string} 长度截断到 1000 以内
 */
function buildContent(action, oldGift, newGift) {
  const oldSnap = toSnapshot(oldGift);
  const newSnap = toSnapshot(newGift);
  let text = '';
  if (action === 'create') {
    text = newSnap ? `新增：${describeSnap(newSnap)}` : '新增记录';
  } else if (action === 'delete') {
    text = oldSnap ? `删除：${describeSnap(oldSnap)}` : '删除记录';
  } else {
    const changes = diffSnapshots(oldSnap, newSnap);
    text = changes.length ? changes.join('；') : '无内容变更';
  }
  return text.slice(0, 1000);
}

/**
 * 写入一条履历
 * @param {object} pool mysql2 pool
 * @param {{eventId:number, giftId:(number|null), name:string, action:string, content:string, operator:string}} p
 */
async function writeLog(pool, p) {
  try {
    await pool.query(
      `INSERT INTO gift_logs (event_id, gift_id, name, action, content, operator)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        Number(p.eventId),
        p.giftId == null ? null : Number(p.giftId),
        (p.name || '').toString().slice(0, 100),
        p.action,
        (p.content || '').toString().slice(0, 1000),
        (p.operator || '未填写').toString().slice(0, 100),
      ]
    );
  } catch (err) {
    // 履历写入失败不应阻断主业务，仅记录错误
    console.error('[giftLog] write failed:', err.message);
  }
}

// 从请求头取操作人：前端 x-operator 因 HTTP 头不支持中文已 encodeURIComponent，这里解码；缺省或解码失败兜底「未填写」
function operatorFromReq(req) {
  const raw = ((req.headers && req.headers['x-operator']) || '').toString().trim();
  if (!raw) return '未填写';
  try {
    return decodeURIComponent(raw) || '未填写';
  } catch {
    return raw || '未填写';
  }
}

module.exports = { buildContent, writeLog, operatorFromReq, toSnapshot };
