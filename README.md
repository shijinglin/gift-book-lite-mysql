# gift-book-lite（MySQL 版）

电子礼簿系统 lite 版本 + 微信小程序。用于在红白事等场景下电子化记录、展示、统计与导出礼金（贺礼/奠礼）账目。

> 本仓库 fork 自 [jingguanzhang/gift-book-lite](https://github.com/jingguanzhang/gift-book-lite)（后者基于 [jingguanzhang/gift-book](https://github.com/jingguanzhang/gift-book) 的二开商用版，并增加了小程序功能）。
> 本分支在保留 `gift-book-lite` 原有功能的基础上，把数据存储从浏览器本地 **IndexedDB** 改为 **MySQL**：新增 `server/` 后端服务，Web 端与微信小程序通过同一套 REST API 读写中心库，实现数据集中存储、跨设备共享。

> ✅ **与原版 gift-book 的功能对齐**：本分支在 `gift-book-lite` 基础上，已补齐原版的两项能力：
> - **物品 / 礼品登记**：礼金记录支持结构化备注（礼品 / 关系 / 电话 / 住址 / 自定义），礼簿卡片与导出均可展示，Excel 额外生成「礼品清单」工作表；
> - **副屏展示**：主屏一键开启副屏窗口（`guest-screen.html`），通过同源 `postMessage` 实时同步礼金列表、事项信息、收款二维码与自定义文字，支持隐私脱敏与全屏。

---

## 一、数据存储：从 IndexedDB 到 MySQL

### 1.1 背景与目标

原项目是纯前端应用：数据分别存在各浏览器的 IndexedDB 与小程序本地存储里，存在以下问题：

- 数据分散，无法跨设备共享（电脑上录的礼金，手机小程序看不到）；
- 无法集中备份，商用场景下数据不可控；
- 商用二开需要服务端统一管理。

目标：引入 MySQL 作为中心存储，Web 端与小程序端共用同一套数据，实现多端同步。

### 1.2 整体思路

浏览器无法直连 MySQL，因此新增一个**轻量后端服务**（Node.js + Express + mysql2）提供 HTTP API，前端的数据访问层改为调用 API：

```
Web (index.html)  ──┐
                    ├──► 后端 API (Node.js + Express + mysql2) ──► MySQL
小程序 (weapp)  ────┘
```

关键设计：**前端数据访问层的方法签名保持不变**（Web 端 `DatabaseService`、小程序 `storage.js` 中的各 store），只把实现内部从 IndexedDB 换成 `fetch` / `wx.request`，上层业务逻辑无需改动；事项删除由后端外键 `ON DELETE CASCADE` 级联清理其礼金与设置。

### 1.3 改造方案

| 端 | 改造内容 |
|----|----------|
| 后端（新增 `server/`） | Express 提供事项 / 礼金 / 设置 CRUD + 背景图上传 API；mysql2 连接池；统一响应 `{ code, message, data }`；下划线列经 `mappers.js` 映射为前端驼峰字段；`initDb.js` 执行建表脚本 |
| Web 端（`index.html`） | `DatabaseService` 内部由 IndexedDB 改为 `fetch` 调用后端 API；`session` 读写从 IndexedDB 改 `localStorage`；背景图改走上传接口，MySQL 存 URL，前端经 Cache API 缓存 |
| 小程序（`wechat-miniprogram/`） | `storage.js` 的 `EventStore` / `GiftStore` / `SettingStore` 改为 `wx.request` 调用同一套 API；`SessionStore` 保持本地 `wx.setStorageSync`；新增 `utils/api.js` 统一请求封装、`utils/sha256.js` 保证与 Web 端密码哈希互通 |

关键设计决策：

- **后端技术栈**：Node.js + Express + mysql2，DB 连接通过环境变量注入；
- **多租户**：保持单租户（无用户体系），单用户多事项，事项间靠独立管理密码隔离；
- **背景图**：上传到服务器文件卷持久化，MySQL 仅存 URL；
- **密码哈希**：前端 SHA-256 透传（Web 用 `crypto.subtle`，小程序用自实现 `sha256`），两端互通，后端不存明文；
- **会话**：`lastEventId` / 密码哈希仅存客户端，不上云，不建表；
- **旧 IndexedDB 数据**：未内置迁移工具，可按需编写「浏览器导出 JSON → 后端批量导入」脚本（见第八章）。

### 1.4 MySQL 建库与建表

建表 DDL 见 [server/sql/schema.sql](server/sql/schema.sql)，手动建库（root）示例如下：

```sql
CREATE DATABASE IF NOT EXISTS app_giftbook
  DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE app_giftbook;

-- 事项
CREATE TABLE events (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(100)    NOT NULL,
  password_hash VARCHAR(64)     NOT NULL,           -- SHA-256 hex
  style         VARCHAR(16)     NOT NULL DEFAULT 'festive', -- festive | solemn
  created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 礼金记录
CREATE TABLE gifts (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id   BIGINT UNSIGNED NOT NULL,
  name       VARCHAR(100)    NOT NULL,
  amount     DECIMAL(12,2)   NOT NULL,
  type       VARCHAR(16)     NOT NULL DEFAULT '现金',
  remark     VARCHAR(255)    NOT NULL DEFAULT '',
  created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_event_id (event_id),
  CONSTRAINT fk_gifts_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 事项设置（字体 / 展示数量；背景图存文件或对象存储，仅存 URL/标识）
CREATE TABLE settings (
  event_id      BIGINT UNSIGNED NOT NULL,
  display_count TINYINT UNSIGNED NOT NULL DEFAULT 12,
  font_name     JSON            NOT NULL,   -- {family,size,color}
  font_label    JSON            NOT NULL,
  font_amount   JSON            NOT NULL,
  background    VARCHAR(255)    DEFAULT NULL, -- 背景图 URL 或资源标识
  updated_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (event_id),
  CONSTRAINT fk_settings_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

> `session`（`lastEventId` / `currentPasswordHash`）属于单端会话状态，无需上云，保留在客户端（`localStorage` / `wx.setStorageSync`）即可，不建表。

### 1.5 增量迁移（已部署的旧库）

`schema.sql` 的建表语句已包含以下新列，**全新部署无需额外操作**。若数据库为此前已部署、缺少新列的旧库，请手动执行：

```sql
USE app_giftbook;

-- 礼金结构化备注（礼品 / 关系 / 电话 / 住址 / 自定义）
ALTER TABLE gifts
  ADD COLUMN remark_data JSON DEFAULT NULL AFTER remark;

-- 副屏配置（隐私开关 / 收款二维码 / 自定义文字 / 布局）
ALTER TABLE settings
  ADD COLUMN guest_config JSON DEFAULT NULL AFTER background;
```

> 两列均允许 `NULL` / 默认空，旧数据不受影响；列缺失时旧记录的 `remarkData` / `guestConfig` 会在前端回退为默认值。

### 1.6 数据模型

数据库 `app_giftbook`（字符集 `utf8mb4`）共 3 张表：

| 表 | 主键 | 索引 / 外键 | 字段 |
|----|------|------------|------|
| `events` | `id`（自增） | — | `name`, `password_hash`（SHA-256 hex）, `style`（festive / solemn）, `created_at`, `updated_at` |
| `gifts` | `id`（自增） | `event_id` 索引；外键 → `events(id)` ON DELETE CASCADE | `event_id`, `name`, `amount`（DECIMAL）, `type`, `remark`, `remark_data`（JSON，结构化礼品备注）, `created_at`, `updated_at` |
| `settings` | `event_id`（主键） | 外键 → `events(id)` ON DELETE CASCADE | `display_count`, `font_name`（JSON）, `font_label`（JSON）, `font_amount`（JSON）, `background`（背景图 URL）, `guest_config`（JSON，副屏配置）, `updated_at` |

> 后端通过 `mappers.js` 把下划线列映射为前端驼峰字段（`passwordHash` / `eventId` / `createdAt` 等），时间转 ISO 字符串，`amount` 转 Number。

---

## 二、项目目录结构

```
gift-book-lite-mysql/
├── index.html                  # Web 单文件应用（UI + Vue 业务逻辑，经后端 API 访问 MySQL）
├── guest-screen.html           # 副屏展示页面（与主屏同源托管，postMessage 实时同步）
├── dist/                       # 静态依赖
│   ├── css/                    # bootstrap / bootstrap-icons / swiper 样式
│   ├── js/                     # vue / xlsx / bootstrap / swiper / jspdf / html2canvas
│   │                            #   + GiftListPDF.js（PDF 生成）、draggableDirective.js
│   ├── img/bg.jpg              # 默认背景图
│   └── css/fonts/              # 图标字体
├── server/                     # 后端服务（Node + Express + mysql2），同域托管前端
├── docs/
│   ├── weapp-readme.md         # 小程序使用说明
│   └── weapp-architecture.md   # 小程序架构设计
├── wechat-miniprogram/         # 微信小程序源码
│   ├── app.js / app.json / app.wxss / sitemap.json
│   ├── pages/index/            # 唯一业务页面
│   └── utils/                  # constants.js / api.js / storage.js / utils.js / sha256.js
├── Dockerfile                  # 应用镜像（构建上下文 = 项目根）
├── .dockerignore
├── docker-compose.yml          # 方案一：应用 + 内置 MySQL，一键起
├── docker-compose.prod.yml     # 方案二：单服务，连接外部 MySQL
└── .env.example                # docker-compose.yml 的环境变量模板
```

---

## 三、功能特性

### Web 端（`index.html` 单文件应用）

- **事项管理**
  - 支持创建多个独立事项（婚礼、寿宴、丧礼等），事项间数据完全隔离。
  - 每个事项设置独立管理密码，密码以 **SHA-256**（`crypto.subtle`）哈希存储。
  - 事项支持两种主题：`喜庆红`（festive）与 `肃穆灰`（solemn），切换主题时自动重置默认字体与背景。
  - 事项可编辑（名称 / 主题 / 密码）、删除（删除时级联清理其礼金与设置）。
  - 进入事项、编辑事项、删除事项、删除礼金均需密码二次确认。
  - 会话自动重连：记录上次进入的事项与密码哈希，刷新后自动解锁（可通过“切换事项”登出清除）。

- **礼金记录**
  - 录入字段：姓名、金额、收款方式（现金 / 微信 / 支付宝 / 其他）、结构化备注（礼品 / 关系 / 电话 / 住址 / 自定义）、录入时间。
  - 金额自动转 **中文大写**（壹贰叁…元角分），用于礼簿展示与导出。
  - 支持新增、编辑、查看详情、删除；新增 / 编辑后列表自动刷新并高亮最新记录。
  - 校验：姓名非空；金额不能为负数，且仅当收款方式为「其他」时允许为 `0`（只送礼未送钱），其余方式必须为正数；新增时若已存在「同名 + 同金额」记录会弹确认，避免重复录入。
  - 新增成功后可选 **语音播报**（Web Speech API，朗读姓名与中文大写金额），开关在「礼簿设置 → 录入提示」，偏好存本地。

- **礼簿展示**
  - 基于 **Swiper 虚拟长列表** 渲染竖排礼簿卡片，性能适应大量记录。
  - 卡片竖排显示：姓名 / 贺礼(或礼金) / 中文大写金额 / 数字金额；登记了「礼品」的记录会在卡片上显示礼品名称徽标。
  - 单屏展示列数可配置（1–24），按断点（640 / 1024 / 1400）自适应。
  - 占位卡片点击可快速新增礼金；数据卡片点击查看详情。
  - 一键 **全屏** 展示，适合大屏 / 现场投屏。

- **副屏展示（第二屏幕）**
  - 主屏「操作 → 开启副屏」打开 `guest-screen.html` 窗口（与主屏同源，由后端托管）。
  - 主屏通过 `postMessage` 实时同步：礼金增删改、翻页、事项切换、设置变更都会推送到副屏。
  - 副屏展示事项标题、礼金卡片网格（姓名 / 标签 / 大写金额 / 数字金额 / 收款方式 / 礼品）、合计人数与金额、收款二维码、自定义文字。
  - 隐私模式：仅最新一条记录显示全名，其余姓名脱敏（保留首字）。
  - 副屏右上角一键全屏，适配现场大屏 / 投影。

- **筛选与排序**
  - 顶部搜索框按姓名模糊搜索。
  - 按收款方式筛选（全部 / 现金 / 微信 / 支付宝 / 其他）。
  - 排序：默认（录入顺序）、时间倒序、金额升序、金额降序。

- **统计**
  - 实时统计总人数、总金额。
  - 按收款方式汇总金额。
  - 统计弹窗内支持按姓名 / 备注二次搜索与按收款方式筛选，并展示筛选后的汇总。

- **导出**
  - 导出 **Excel**（`.xlsx`，主表含序号、姓名、金额、大写金额、收款方式、礼品、关系、电话、住址、备注、录入时间及总计行；存在礼品备注时自动附加「礼品清单」工作表）—— 基于 SheetJS。
  - 导出 **PDF**（按当前主题 / 字体 / 背景 / 单屏数量分页排版）—— 基于 jsPDF + html2canvas，逻辑封装于 `dist/js/GiftListPDF.js`。

- **礼簿设置**
  - 自定义背景图：上传后存服务器（URL 持久化到 MySQL），前端经 **Cache API** 缓存（`giftbook-images-v1`），可清除恢复默认图。
  - 字体设置：姓名字体 / 标签字体 / 金额字体，支持字体族、字号（14–96px）、颜色；支持通过 **Font Access API** 读取本地字体列表。
  - 单屏展示数量（1–24）。
  - 所有设置按事项独立保存。
  - **副屏配置**：上传支付宝 / 微信收款二维码（存服务器，URL 持久化到 MySQL），填写副屏底部自定义文字，开启隐私模式（副屏仅最新一条显示全名，其余姓名脱敏）。
  - **录入提示**：语音播报开关，偏好本地存储。

- **安全与体验**
  - 禁用右键菜单、禁用 F12 / Ctrl+Shift+I 等开发者工具快捷键。
  - 首次加载 Loading 遮罩；窗口尺寸 / 横竖屏变化时自动刷新分页布局。

### 微信小程序（`wechat-miniprogram/`）

- 单页面架构（`pages/index`），通过布尔状态控制各类自制弹窗（事项表单、礼金表单、礼金详情、设置、统计、密码确认），避免多页面跳转。
- 数据层封装于 `utils/`：
  - `storage.js`：`EventStore` / `GiftStore` / `SettingStore` 走后端 API（`wx.request`），`SessionStore` 保持本地 `wx.setStorageSync`（会话不上云）。
  - `api.js`：统一封装 `wx.request` / `wx.uploadFile`，解析 `{ code, message, data }`。
  - `constants.js`：支付方式、主题、默认字体 / 默认设置、`API_BASE_URL`（后端地址）。
  - `utils.js`：金额格式化、中文大写、主题规范化、字体约束、`sha256`（与 Web 端 `crypto.subtle` 结果一致，保证两端密码互通）。
- 功能与 Web 端对齐：事项增删改查 + 密码锁、礼金 CRUD、筛选排序、统计、设置（背景图通过上传接口存服务器，返回 URL 持久化）。
- 礼簿列表采用 `scroll-view + grid`（非 Swiper），满足一般场景性能。
- 已知限制：Excel / PDF 导出受小程序环境限制，目前按钮为占位提示，需接入云函数或第三方服务实现。

---

## 四、技术栈

| 端 | 技术 |
|----|------|
| Web UI | Vue 3（global build，`createApp` 组合式 API）、Bootstrap 5、Bootstrap Icons |
| Web 展示 | Swiper（虚拟列表）、自定义竖排卡片样式 |
| Web 导出 | SheetJS（xlsx）、jsPDF + html2canvas（`GiftListPDF.js`） |
| Web 存储 | MySQL（经后端 API 访问）、`localStorage`（会话）、Cache API（背景图缓存） |
| Web 安全 | `crypto.subtle` SHA-256 密码哈希 |
| 小程序 | 微信原生框架 + 后端 API（`wx.request` / `uploadFile`）+ 自实现 SHA-256 |

后端服务（`server/`）已落地，Web 端与小程序均通过同一套 REST API 访问 MySQL，数据集中存储、跨设备共享。

---

## 五、后端服务与 API

`server/` 后端提供 REST API + 背景图上传，作为 Web 端与小程序端的统一数据源；Web 端 `DatabaseService` 与小程序 `storage.js` 均已改造为调用此 API（方法签名保持不变，见 1.2 / 1.3）。

### 5.1 后端目录结构

```
server/
├── package.json
├── .env.example          # 复制为 .env 并填写 MySQL 连接
├── .gitignore
├── sql/
│   └── schema.sql        # 建库建表 DDL（events / gifts / settings）
├── uploads/              # 背景图上传目录（静态暴露在 /uploads）
└── src/
    ├── index.js          # Express 入口
    ├── config.js         # 环境变量配置
    ├── db.js             # mysql2 连接池
    ├── initDb.js         # 执行 schema.sql 初始化数据库
    ├── routes/
    │   ├── events.js     # 事项 CRUD
    │   ├── gifts.js      # 礼金 CRUD + 按事项查询
    │   ├── settings.js   # 事项设置读写（upsert）
    │   └── upload.js     # 背景图上传（multer）
    └── utils/
        ├── response.js   # 统一响应 { code, message, data }
        ├── asyncHandler.js
        └── mappers.js    # 数据行 -> 前端驼峰对象
```

### 5.2 API 一览

统一返回 `{ code, message, data }`，`code=0` 为成功。前端 `DatabaseService` / store 的方法与下方 API 一一对应（事项删除由外键级联完成，无独立接口）。

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/events` | 全部事项 |
| GET | `/api/events/:id` | 单个事项 |
| POST | `/api/events` | 新建事项 `{ name, passwordHash, style }` |
| PUT | `/api/events/:id` | 更新事项 |
| DELETE | `/api/events/:id` | 删除事项（级联删除礼金/设置） |
| GET | `/api/events/:id/gifts` | 某事项的礼金列表 |
| POST | `/api/gifts` | 新建礼金 `{ eventId, name, amount, type, remark }` |
| PUT | `/api/gifts/:id` | 更新礼金 |
| DELETE | `/api/gifts/:id` | 删除礼金 |
| GET | `/api/events/:id/settings` | 事项设置（无则 `data:null`） |
| PUT | `/api/events/:id/settings` | 保存设置（upsert），含 `background` 字段 |
| POST | `/api/upload/background` | 上传背景图（表单字段 `file`），返回 `{ url }` |
| GET | `/uploads/<file>` | 静态访问已上传背景图 |

> 说明：`session`（自动重连用的 `lastEventId` / 密码哈希）仍保留在客户端，不上云，无对应表。密码哈希沿用前端 SHA-256 透传，后端不做明文存储。

---

## 六、运行与部署

### 6.1 部署形态

后端 Express 已内置托管前端：访问 `http://<host>:<port>/` 即返回 `index.html`，`/dist/*` 静态资源、`/api/*` 接口、`/uploads/*` 背景图，以及副屏页面 `/guest-screen.html` 均在**同一域名同一端口**下提供。因此：

- **单站部署（推荐）**：把 `server/` + 项目根的 `index.html`、`guest-screen.html`、`dist/` 一起部署，前端默认 `API_BASE=""`（同域相对路径），**无跨域、无需配置 CORS**。外层用 Nginx 反向代理终止 HTTPS（证书配在 Nginx，后端保持单 HTTP 端口），一个域名即可对外提供 Web 服务。
- **分离部署（可选）**：前端单独放静态托管/CDN，后端独立部署。此时需在 `index.html` 顶部把 `API_BASE` 改成后端的完整地址（如 `https://api.example.com`），并在后端放开对应 CORS 源。

### 6.2 Node.js 直接部署（本地运行）

前置：本机已安装并启动 MySQL（5.7+ / 8.0），并已按 1.4 建库授权。

```powershell
cd server
copy .env.example .env      # 编辑 .env 填写 DB_PASSWORD 等 MySQL 连接信息
npm install
npm run init-db             # 建表（库需事先存在并授权）
npm start                   # 启动服务，默认 http://localhost:3000
```

访问 `http://localhost:3000/` 即可。健康检查：`GET http://localhost:3000/api/health` → `{ "code": 0, "message": "ok" }`。

生产环境推荐用 Docker 部署（见第七章）。

### 6.3 微信小程序导入与联调

用微信开发者工具选择 `wechat-miniprogram` 目录导入即可，详见 [docs/weapp-readme.md](docs/weapp-readme.md)。

联调后端：打开 `wechat-miniprogram/utils/constants.js`，把 `API_BASE_URL` 改成后端地址（如 `https://your-domain.com`）。由于 `wx.request` 要求 **HTTPS + 合法域名**，需在「微信公众平台 → 开发 → 开发管理 → 服务器域名」中配置 request / uploadFile 合法域名；开发阶段可在开发者工具「详情 → 本地设置」勾选「不校验合法域名、TLS 版本以及 HTTPS 证书」临时调试。

---

## 七、编译与发布（Docker）

项目根目录提供 `Dockerfile` + `.dockerignore`，以及两份 Compose 配置，按需选用。镜像构建上下文为**项目根目录**（镜像内需同时包含 `index.html`、`guest-screen.html`、`dist/` 与 `server/`，缺一不可——少了 `guest-screen.html` 会导致副屏 404）。

### 7.1 构建镜像

> 目录约定：源码放在 `/data/giftbook/src`，上传文件放在 `/data/giftbook/files`，两者分离。`git pull` 只更新 `src`，**不会覆盖** `files` 下的上传资源。首次部署：`git clone <仓库地址> /data/giftbook/src`，并 `mkdir -p /data/giftbook/files`。

```bash
cd /data/giftbook/src      # 进入源码目录（git clone 目标）
git pull                   # 拉取最新代码（只影响 src，不会动 files）
cd gift-book-lite-mysql/   # 进入项目名称目录
docker build -t giftbook:1.0.2612.17 .
docker images              # 查看已构建的镜像
```

> 镜像版本号 `1.0.2612.17` 可自定义；`docker-compose.prod.yml` 中的 `image` 字段需与之一致。

### 7.2 方案一：`docker-compose.yml`（应用 + 内置 MySQL，一键起）

适合没有现成 MySQL、希望一套 Compose 拉起全部服务的场景。

1. 配置环境变量：
   ```bash
   cp .env.example .env
   ```
   编辑 `.env`，至少填写 `DB_PASSWORD`、`MYSQL_ROOT_PASSWORD`；可选 `PUBLIC_BASE_URL`（对外 HTTPS 域名）、`APP_PORT`（宿主机端口）。
2. 构建并启动：
   ```bash
   docker compose up -d --build
   ```
3. 访问：`http://<服务器IP>:<APP_PORT>/`（默认 3000）。

持久化目录（宿主机，容器重建不丢失）：
- `./data/mysql` → MySQL 数据
- `./data/uploads` → 上传的背景图

> 首次启动会自动建表（库由 MySQL 容器的 `MYSQL_DATABASE` 自动创建），应用用业务用户 `DB_USER` 连接。`.env` 已被 `.gitignore` / `.dockerignore` 排除，不会提交或打进镜像。

### 7.3 方案二：`docker-compose.prod.yml`（单服务，连接外部 MySQL）

适合已有外部 MySQL 的生产环境。表结构需事先在外部库建好（执行 [server/sql/schema.sql](server/sql/schema.sql)，并给业务用户授权建表权限）。

1. 编辑 `docker-compose.prod.yml`，确认数据库连接信息与外部 MySQL 一致：
   ```yaml
   environment:
     - DB_HOST=172.17.0.1
     - DB_PORT=8306
     - DB_NAME=app_giftbook
     - DB_USER=giftbook
     - DB_PASSWORD=你的密码      # 注意：compose 中 $ 是插值符，密码含 $ 需写成 $$
     - PUBLIC_BASE_URL=          # 对外 HTTPS 域名，反代正确转发时可留空
   ```
2. 在源码目录启动：
   ```bash
   cd /data/giftbook/src
   docker compose -f docker-compose.prod.yml up -d
   docker compose -f docker-compose.prod.yml logs -f
   ```
3. 访问：`http://<服务器IP>:8080/`（compose 中 `ports` 映射为 `8080:3000`，可按需修改）。

持久化目录：
- 宿主机 `/data/giftbook/files` → 容器内 `/app/server/uploads`（上传背景图；容器侧路径由代码写死，**不要改**）

> 外部 MySQL 需提前建库并授权：
> ```sql
> CREATE DATABASE IF NOT EXISTS app_giftbook DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
> GRANT ALL PRIVILEGES ON app_giftbook.* TO 'giftbook'@'%';
> FLUSH PRIVILEGES;
> ```

### 7.4 常用命令

以下命令均在源码目录 `/data/giftbook/src` 下执行：

```bash
docker compose -f docker-compose.prod.yml up -d        # 启动
docker compose -f docker-compose.prod.yml down         # 停止并删除容器
docker compose -f docker-compose.prod.yml logs -f      # 查看日志
docker compose -f docker-compose.prod.yml restart      # 重启
```

更新发布：重新 `git pull` + `docker build` 出新版本镜像后，把 `docker-compose.prod.yml` 里的 `image` tag 改成新版本，再执行 `up -d` 即可滚动重建容器。

> 生产环境建议外层用 Nginx 反向代理终止 HTTPS，转发到 `127.0.0.1:8080`（或 `APP_PORT`）；后端已开启 `trust proxy`，反代正确转发 `X-Forwarded-Proto` 时，背景图返回的 URL 会自动使用 https。

---

## 八、将来扩展方向建议

以下为后续可考虑的演进方向（当前未实现，供规划参考）：

1. ~~**物品登记**~~ ✅ 已实现：结构化礼品备注（礼品 / 关系 / 电话 / 住址 / 自定义）+ Excel「礼品清单」工作表。
2. ~~**副屏展示**~~ ✅ 已实现：`guest-screen.html` 副屏 + 同源 `postMessage` 实时同步，支持隐私脱敏与全屏。
3. **用户体系与多租户**：引入登录鉴权（账号 / 微信授权），事项归属到用户，支持多用户隔离与协作——商用多客户场景的关键前提。
4. **密码哈希后端化**：从前端 SHA-256 透传升级为后端 `bcrypt` / `argon2` 加盐哈希，提升抗彩虹表与暴力破解能力。
5. **背景图迁对象存储**：把上传文件从宿主机卷迁移到 OSS / COS / 七牛等对象存储，便于水平扩展与 CDN 加速。
6. **小程序导出能力**：目前小程序 Excel / PDF 导出为占位，可接入云函数或第三方服务实现完整导出。
7. **旧数据迁移工具**：提供浏览器端「导出 IndexedDB → JSON」+ 后端「批量导入」的一键迁移工具，降低老用户切换成本。
8. **数据备份与归档**：增加定时全量备份、按事项导出归档的能力，满足商用数据安全要求。
9. **操作审计日志**：记录礼金的增删改操作人与时间，便于对账与追溯。

---

## License

遵循上游 [jingguanzhang/gift-book-lite](https://github.com/jingguanzhang/gift-book-lite) 的许可协议。
