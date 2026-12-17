// 简易鉴权 token：主屏验证事项密码后签发，副屏 / 主屏后续请求凭此访问受保护接口。
// token = base64url(eventId) + "." + expireAt(ms) + "." + hmacSha256(eventId + "." + expireAt, SECRET)
const crypto = require("crypto");
const { fail } = require("./response");

const SECRET = process.env.AUTH_SECRET || "giftbook-dev-secret-please-change";
const TOKEN_TTL = 12 * 60 * 60 * 1000; // 12 小时

function b64url(s) {
  return Buffer.from(String(s)).toString("base64url");
}

function sign(eventId, expireAt) {
  const payload = `${eventId}.${expireAt}`;
  const sig = crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
  return `${b64url(eventId)}.${expireAt}.${sig}`;
}

// 签发 token（已校验密码通过后调用）
function issueToken(eventId) {
  const expireAt = Date.now() + TOKEN_TTL;
  return { token: sign(eventId, expireAt), expireAt };
}

// 校验 token，返回 { eventId, expireAt } 或 null
function verifyToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  let eventId;
  try {
    eventId = Buffer.from(parts[0], "base64url").toString();
  } catch {
    return null;
  }
  const expireAt = Number(parts[1]);
  if (!Number.isFinite(expireAt) || Date.now() > expireAt) return null;
  const expected = sign(eventId, expireAt);
  if (expected !== token) return null;
  return { eventId: Number(eventId), expireAt };
}
// Express 中间件工厂：校验 x-auth-token。
// eventIdSource 指定从哪里取期望的事项 id 做匹配（防止拿 A 事项 token 访问 B 事项）：
//   'params.id'      —— req.params.id 即事项 id（/api/events/:id 的写操作）
//   'params.eventId' —— req.params.eventId（/api/events/:eventId/gifts、/settings）
//   'body.eventId'   —— req.body.eventId（POST /api/gifts）
//   不传             —— 只校验 token 有效，不做事项匹配（需在处理函数内自行校验归属）
function requireAuth(eventIdSource) {
  return (req, res, next) => {
    const token = req.headers["x-auth-token"];
    const decoded = verifyToken(token);
    if (!decoded) return fail(res, "授权已过期或未授权，请在主屏重新验证", 401, 401);
    let expectedId;
    if (eventIdSource === "params.id") expectedId = req.params.id;
    else if (eventIdSource === "params.eventId") expectedId = req.params.eventId;
    else if (eventIdSource === "body.eventId") expectedId = req.body && req.body.eventId;
    if (expectedId !== undefined && Number(expectedId) !== decoded.eventId) {
      return fail(res, "授权事项不匹配", 403, 403);
    }
    req.authEventId = decoded.eventId;
    next();
  };
}

module.exports = { issueToken, verifyToken, requireAuth };
