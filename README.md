# gift-book-lite（MySQL 版）

电子礼簿系统 + 微信小程序。用于在红白事等场景下电子化记录、展示、统计与导出礼金（贺礼/奠礼）账目。

> 本仓库 fork 自 jingguanzhang/gift-book-lite（后者基于 jingguanzhang/gift-book 的二开商用版，并增加了小程序功能）。本分支在保留 gift-book-lite 原有功能的基础上，把数据存储从浏览器本地 IndexedDB 改为 MySQL：新增 server/ 后端服务，Web 端与微信小程序通过同一套 REST API 读写中心库，实现数据集中存储、跨设备共享。
---

## 一、数据存储方案

### 1.1 背景与目标

纯前端本地存储（浏览器 IndexedDB / 小程序本地存储）存在以下问题：

- 数据分散，无法跨设备共享（电脑上录的礼金，手机小程序看不到）；
- 无法集中备份，商用场景下数据不可控；
- 缺少服务端统一管理。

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

-- 事项（礼簿）
CREATE TABLE IF NOT EXISTS events (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '事项主键',
  name          VARCHAR(100)    NOT NULL                COMMENT '事项名称',
  password_hash VARCHAR(64)     NOT NULL                COMMENT '管理密码 SHA-256 hex（前端 crypto.subtle 哈希）',
  style         VARCHAR(16)     NOT NULL DEFAULT 'festive' COMMENT '主题：festive 喜庆红 / solemn 肃穆灰',
  is_deleted    TINYINT(1)      NOT NULL DEFAULT 0      COMMENT '软删除标志：0 正常，1 已删除（保留原数据，列表/详情默认过滤）',
  deleted_at    DATETIME        DEFAULT NULL            COMMENT '软删除时间',
  created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (id),
  KEY idx_is_deleted (is_deleted)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='事项（礼簿）';

-- 礼金记录
CREATE TABLE IF NOT EXISTS gifts (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '礼金记录主键',
  event_id    BIGINT UNSIGNED NOT NULL                COMMENT '所属事项 id',
  name        VARCHAR(100)    NOT NULL                COMMENT '送礼人姓名',
  amount      DECIMAL(12,2)   NOT NULL                COMMENT '礼金金额（元）',
  type        VARCHAR(16)     NOT NULL DEFAULT '现金'  COMMENT '收款方式：现金 / 微信 / 支付宝 / 其他',
  remark      VARCHAR(255)    NOT NULL DEFAULT ''      COMMENT '备注（纯文本）',
  remark_data JSON            DEFAULT NULL            COMMENT '结构化备注 JSON：{gift,relation,phone,address,custom}',
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '录入时间',
  updated_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '最后修改时间（副屏据此取最后修改人）',
  PRIMARY KEY (id),
  KEY idx_event_id (event_id),
  CONSTRAINT fk_gifts_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='礼金记录';

-- 礼金修改履历（增 / 删 / 改，含操作人与时间，便于对账追溯）
CREATE TABLE IF NOT EXISTS gift_logs (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '履历主键',
  event_id    BIGINT UNSIGNED NOT NULL                COMMENT '所属事项 id',
  gift_id     BIGINT UNSIGNED DEFAULT NULL            COMMENT '关联礼金 id（仅索引不建外键，物理删礼金后履历仍可追溯）',
  name        VARCHAR(100)    NOT NULL                COMMENT '送礼人姓名（履历快照）',
  action      VARCHAR(16)     NOT NULL                COMMENT '操作类型：create 新增 / update 修改 / delete 删除',
  content     VARCHAR(1000)   NOT NULL                COMMENT '变更内容可读描述',
  operator    VARCHAR(100)    NOT NULL DEFAULT ''      COMMENT '操作人',
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '操作时间',
  PRIMARY KEY (id),
  KEY idx_event_id (event_id),
  KEY idx_gift_id (gift_id),
  CONSTRAINT fk_gift_logs_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='礼金修改履历';

-- 事项设置（字体 / 展示数量 / 背景图 / 副屏配置；背景图存服务器，仅持久化 URL）
CREATE TABLE IF NOT EXISTS settings (
  event_id      BIGINT UNSIGNED NOT NULL                COMMENT '所属事项 id（主键，一事项一行）',
  display_count TINYINT UNSIGNED NOT NULL DEFAULT 12    COMMENT '单屏展示卡片数量（1-24）',
  font_name     JSON            NOT NULL                COMMENT '姓名字体配置 {family,size,color}',
  font_label    JSON            NOT NULL                COMMENT '标签字体配置 {family,size,color}',
  font_amount   JSON            NOT NULL                COMMENT '金额字体配置 {family,size,color}',
  background    VARCHAR(255)    DEFAULT NULL            COMMENT '背景图 URL',
  guest_config  JSON            DEFAULT NULL            COMMENT '副屏配置 JSON：{wechatQrcode,alipayQrcode,customText}',
  updated_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (event_id),
  CONSTRAINT fk_settings_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='事项设置';
```

> `session`（`lastEventId` / `currentPasswordHash`）属于单端会话状态，无需上云，保留在客户端（`localStorage` / `wx.setStorageSync`）即可，不建表。

### 1.5 数据模型

数据库 `app_giftbook`（字符集 `utf8mb4`）共 4 张表：

| 表 | 主键 | 索引 / 外键 | 字段 |
|----|------|------------|------|
| `events` | `id`（自增） | `idx_is_deleted`（软删除过滤） | `name`, `password_hash`（SHA-256 hex）, `style`（festive / solemn）, `is_deleted`（0 正常 / 1 已删，软删除）, `deleted_at`（软删除时间）, `created_at`, `updated_at` |
| `gifts` | `id`（自增） | `event_id` 索引；外键 → `events(id)` ON DELETE CASCADE | `event_id`, `name`, `amount`（DECIMAL）, `type`, `remark`, `remark_data`（JSON，结构化礼品备注）, `created_at`, `updated_at` |
| `gift_logs` | `id`（自增） | `event_id` / `gift_id` 索引；外键 → `events(id)` ON DELETE CASCADE | `event_id`, `gift_id`, `name`, `action`（create / update / delete）, `content`（修改内容可读描述）, `operator`（操作人）, `created_at` |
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
│   ├── img/                  # 内置背景图：bg.jpg（喜庆红）、bg2.jpg（肃穆灰）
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
  - 事项可编辑（名称 / 主题 / 密码）、**软删除**（置 `is_deleted=1` 并记录删除时间，礼金 / 设置 / 履历数据全部保留，列表与详情不再显示；数据库把对应行 `is_deleted` 改回 0、`deleted_at` 置 NULL 即可恢复）。
  - 进入事项、编辑事项、删除事项、删除礼金均需密码二次确认。
  - 会话自动重连：验证事项密码后获取访问 token 并本地缓存，刷新后自动恢复（可通过“切换事项”登出清除）。

- **礼金记录**
  - 录入字段：姓名、金额、收款方式（现金 / 微信 / 支付宝 / 其他）、结构化备注（礼品 / 关系 / 电话 / 住址 / 自定义）、录入时间。
  - 金额自动转 **中文大写**（壹贰叁…元角分），用于礼簿展示与导出。
  - 支持新增、编辑、查看详情、删除；新增 / 编辑后列表自动刷新并高亮最新记录。
  - 校验：姓名非空；金额不能为负数，且仅当收款方式为「其他」时允许为 `0`（只送礼未送钱），其余方式必须为正数；新增时若已存在「同名 + 同金额」记录会弹确认，避免重复录入。
  - 新增成功后可选 **语音播报**（Web Speech API，朗读姓名与中文大写金额），开关在「礼簿设置 → 录入提示」，偏好存本地。
  - **修改履历**：礼金的新增 / 修改 / 删除均自动记录到 `gift_logs`（修改时间、姓名、「字段：旧值 → 新值」的变更内容、操作人），可在礼金详情弹窗点「修改履历」查看；导出 Excel / PDF 时自动附带履历，便于现场对账与事后追溯。

- **礼簿展示**
  - 基于 **Swiper 虚拟长列表** 渲染竖排礼簿卡片，性能适应大量记录。
  - 卡片竖排显示：姓名 / 贺礼(或礼金) / 中文大写金额 / 数字金额；登记了「礼品」的记录会在卡片上显示礼品名称徽标。
  - 单屏展示列数可配置（1–24），按断点（640 / 1024 / 1400）自适应。
  - 占位卡片点击可快速新增礼金；数据卡片点击查看详情。
  - 一键 **全屏** 展示，适合大屏 / 现场投屏。
  - **整页翻页**：左右箭头一次翻一整页（按断点自适应每页 3 / 6 / 8 / 12 条），不再逐条滑动，吸附定位便于现场翻看。
  - 顶部统计条除总人数 / 总金额外，实时显示 **本页人数** 与 **当页小计金额**，随翻页同步变化，方便核对当前页账目。

- **副屏展示（第二屏幕）**
  - 主屏「操作 → 开启副屏」打开 `guest-screen.html`，URL 携带 `eventId`（与主屏同源，由后端托管），刷新或直接访问均能自拉渲染。
  - 鉴权：主屏验证事项密码后签发访问 token（存 `localStorage`，与副屏同源共享），副屏凭 token 自拉礼金与设置；**主屏未验证密码前，副屏 URL 不显示任何礼金数据**（提示未授权）。主屏数据变更仍通过 `postMessage` 实时推送到副屏覆盖渲染。
  - 副屏分左右布局：左侧约 1/3 宽竖排展示收款二维码（微信在上、支付宝在下）；右侧展示礼金竖排卡片（样式与主屏礼簿一致：姓名 / 贺礼(或礼金) / 中文大写金额 / 数字金额，礼品显示在卡片底部）。
  - 右侧只显示**最后被修改的人**的礼金记录：按 `updatedAt` 取最近一次被新增 / 修改的那条记录的姓名，该姓名的**所有同名记录**均展示，不同名隐藏；主屏每次保存后通过 `postMessage` 实时刷新副屏（副屏未开启时保存不报错），副屏也可凭 token 自拉接口兜底渲染。
  - 抬头显示「事项名称 - 自定义文字」（用半角减号连接，前后各一个空格）；副屏不再显示总人数与合计金额。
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
  - 导出 **Excel**（`.xlsx`，主表含序号、姓名、金额、大写金额、收款方式、礼品、关系、电话、住址、备注、录入时间及总计行；存在礼品备注时自动附加「礼品清单」工作表；存在修改履历时自动附加「修改履历」工作表）—— 基于 SheetJS。
  - 导出 **PDF**（按当前主题 / 字体 / 背景 / 单屏数量分页排版）—— 基于 jsPDF + html2canvas，逻辑封装于 `dist/js/GiftListPDF.js`；礼金页背景随主题固定：**喜庆红**用 `dist/img/bg.jpg`、**肃穆灰**用 `dist/img/bg2.jpg`，含最后一页均保留背景；存在修改履历时，礼金页后自动追加履历分页，**履历页（无论多少页）一律白底、无背景图**，仅保留基础表格（修改时间 / 姓名 / 修改内容 / 操作人）。

- **礼簿设置**
  - 自定义背景图：上传后存服务器（URL 持久化到 MySQL），前端经 **Cache API** 缓存（`giftbook-images-v1`），可清除恢复默认图。
  - 字体设置：姓名字体 / 标签字体 / 金额字体，支持字体族、字号（14–96px）、颜色；支持通过 **Font Access API** 读取本地字体列表。
  - 单屏展示数量（1–24）。
  - 所有设置按事项独立保存。
  - **副屏配置**：上传支付宝 / 微信收款二维码（存服务器，URL 持久化到 MySQL），填写副屏抬头自定义文字（显示在事项名称之后，用「 - 」连接）。
  - **录入提示**：语音播报开关，偏好本地存储。

- **安全与体验**
  - 禁用右键菜单、禁用 F12 / Ctrl+Shift+I 等开发者工具快捷键。
  - 首次加载 Loading 遮罩；窗口尺寸 / 横竖屏变化时自动刷新分页布局。
  - **主题样式一致**：顶部统计角标、修改履历弹窗、PDF 导出样式均跟随当前主题（喜庆红 / 肃穆灰），不会出现喜庆主题下显示肃穆灰控件的错配。

### 微信小程序（`wechat-miniprogram/`）

- 单页面架构（`pages/index`），通过布尔状态控制各类自制弹窗（事项表单、礼金表单、礼金详情、设置、统计、密码确认），避免多页面跳转。
- 数据层封装于 `utils/`：
  - `storage.js`：`EventStore` / `GiftStore` / `SettingStore` 走后端 API（`wx.request`）；`SessionStore` 按事项缓存后端 `verify` 签发的访问 token（`wx.setStorageSync`，token 不上云），解锁 / 重连均以是否持有有效 token 为准。
  - `api.js`：统一封装 `wx.request` / `wx.uploadFile`，解析 `{ code, message, data }`；持有 token 时自动携带 `x-auth-token`，401/403 清理 token 并通知页面重新验证。
  - `constants.js`：支付方式、主题、默认字体 / 默认设置、`API_BASE_URL`（后端地址）。
  - `utils.js`：金额格式化、中文大写、主题规范化、字体约束、`sha256`（与 Web 端 `crypto.subtle` 结果一致，保证两端密码互通）。
- 功能与 Web 端一致：事项增删改查 + 密码锁、礼金 CRUD、筛选排序、统计、设置（背景图通过上传接口存服务器，返回 URL 持久化）。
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
│   └── schema.sql        # 建库建表 DDL（events 含软删除字段 / gifts / gift_logs 履历 / settings）
├── uploads/              # 背景图上传目录（静态暴露在 /uploads）
└── src/
    ├── index.js          # Express 入口
    ├── config.js         # 环境变量配置
    ├── db.js             # mysql2 连接池
    ├── initDb.js         # 执行 schema.sql 初始化数据库
    ├── routes/
    │   ├── events.js     # 事项 CRUD（软删除）
    │   ├── gifts.js      # 礼金 CRUD + 按事项查询（增删改写履历）
    │   ├── logs.js       # 礼金修改履历查询
    │   ├── settings.js   # 事项设置读写（upsert）
    │   └── upload.js     # 背景图上传（multer）
    └── utils/
        ├── response.js   # 统一响应 { code, message, data }
        ├── asyncHandler.js
        ├── auth.js       # 访问 token 校验中间件
        ├── giftLog.js    # 礼金履历：快照 / 差异描述 / 写日志 / 操作人解析
        └── mappers.js    # 数据行 -> 前端驼峰对象
```

### 5.2 API 一览

统一返回 `{ code, message, data }`，`code=0` 为成功。前端 `DatabaseService` / store 的方法与下方 API 一一对应（事项删除为软删除，保留礼金 / 设置 / 履历数据）。

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/events` | 全部事项 |
| GET | `/api/events/:id` | 单个事项 |
| POST | `/api/events` | 新建事项 `{ name, passwordHash, style }` |
| PUT | `/api/events/:id` | 更新事项 |
| DELETE | `/api/events/:id` | 删除事项（软删除，保留礼金/设置/履历数据） |
| POST | `/api/events/:id/verify` | 验证事项管理密码，成功返回 12h 访问 token `{ token, expireAt }` |
| GET | `/api/events/:id/gifts` | 某事项的礼金列表 |
| POST | `/api/gifts` | 新建礼金 `{ eventId, name, amount, type, remark }` |
| PUT | `/api/gifts/:id` | 更新礼金 |
| DELETE | `/api/gifts/:id` | 删除礼金 |
| GET | `/api/events/:id/logs` | 礼金修改履历（增/删/改，含操作人与时间，便于对账追溯） |
| GET | `/api/events/:id/settings` | 事项设置（无则 `data:null`） |
| PUT | `/api/events/:id/settings` | 保存设置（upsert），含 `background` 字段 |
| POST | `/api/upload/background` | 上传礼簿背景图（表单字段 `file`，需鉴权），返回 `{ url }` |
| POST | `/api/upload/qr` | 上传副屏收款二维码（表单字段 `file`，需鉴权），返回 `{ url }` |
| GET | `/uploads/<file>` | 静态访问已上传的背景图 / 二维码 |

> 说明：`session`（自动重连用的 `lastEventId`）与访问 token 保留在客户端（`localStorage` / `wx.setStorageSync`），不上云，无对应表。密码哈希沿用前端 SHA-256 透传，后端不做明文存储；`POST /api/events/:id/verify` 校验成功后签发访问 token，礼金 / 设置读写、事项写操作及背景图 / 二维码上传需在请求头携带 `x-auth-token`，无效或过期返回 401，事项不匹配返回 403。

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

## License

本项目遵循相应开源许可协议。
