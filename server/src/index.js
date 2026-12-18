const express = require('express');
const cors = require('cors');
const path = require('path');
const config = require('./config');

const eventsRouter = require('./routes/events');
const giftsRouter = require('./routes/gifts');
const settingsRouter = require('./routes/settings');
const uploadRouter = require('./routes/upload');
const logsRouter = require('./routes/logs');

const app = express();

// 反向代理（如 Nginx）终止 HTTPS 后，req.protocol / req.ip 需信任代理头，
// 否则上传返回的背景图 URL 会被拼成 http。
app.set('trust proxy', true);

// 前端项目根目录（仅暴露 index.html 与 dist/，避免泄露 server 源码 / .env / node_modules）
const FRONTEND_DIR = path.join(__dirname, '..', '..');

app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// 背景图静态访问
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

// 前端静态资源
app.use('/dist', express.static(path.join(FRONTEND_DIR, 'dist')));

// 健康检查
app.get('/api/health', (req, res) =>
  res.json({ code: 0, message: 'ok', data: { ts: Date.now() } })
);

// 业务路由（必须在前端回退之前挂载）
app.use('/api/events', eventsRouter); // /api/events, /api/events/:id
app.use('/api', giftsRouter); // /api/events/:id/gifts, /api/gifts, /api/gifts/:id
app.use('/api', settingsRouter); // /api/events/:id/settings
app.use('/api', logsRouter); // /api/events/:id/logs
app.use('/api/upload', uploadRouter); // /api/upload/background, /api/upload/qr

// 副屏页面（与主屏同源托管，供主屏 window.open 打开并通过 postMessage 通信）
app.get('/guest-screen.html', (req, res) => {
  res.sendFile(path.join(FRONTEND_DIR, 'guest-screen.html'));
});

// 前端单页回退：非 /api、非 /uploads、非 /dist 的 GET 请求一律返回 index.html
app.use((req, res, next) => {
  if (
    req.method === 'GET' &&
    !req.path.startsWith('/api') &&
    !req.path.startsWith('/uploads') &&
    !req.path.startsWith('/dist')
  ) {
    return res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
  }
  next();
});

// 404
app.use((req, res) =>
  res.status(404).json({ code: 404, message: 'Not Found', data: null })
);

// 统一错误处理
app.use((err, req, res, next) => {
  console.error('[ERROR]', err);
  const status = err.status || 500;
  res.status(status).json({ code: status, message: err.message || '服务器内部错误', data: null });
});

const port = config.port;
const host = config.host;
app.listen(port, host, () => {
  console.log(`gift-book-lite server running at http://${host}:${port}`);
});
