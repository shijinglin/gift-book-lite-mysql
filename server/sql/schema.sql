-- =============================================================================
-- gift-book-lite MySQL 建表脚本（仅建表，不建库）
-- -----------------------------------------------------------------------------
-- 数据库需事先存在：
--   - Docker 部署：由 mysql 容器的 MYSQL_DATABASE 环境变量自动创建；
--   - 手动部署（root）：先执行
--       CREATE DATABASE IF NOT EXISTS app_giftbook
--         DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
--     再用业务用户执行：mysql -u <user> -p app_giftbook < server/sql/schema.sql
--   - 容器启动时 `npm run init-db` 会自动执行本文件（CREATE TABLE IF NOT EXISTS，幂等）。
-- 说明：事项删除为软删除（置 is_deleted=1），不物理删行，故 gifts / gift_logs / settings
--       上的外键 ON DELETE CASCADE 不会在正常删除时触发，关联数据全部保留。
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 事项表：一个事项 = 一场婚礼 / 寿宴 / 丧礼等独立礼簿，事项间数据完全隔离
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 礼金记录表：某人在某事项上的随礼记录
-- ---------------------------------------------------------------------------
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
  CONSTRAINT fk_gifts_event FOREIGN KEY (event_id)
    REFERENCES events (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='礼金记录';

-- ---------------------------------------------------------------------------
-- 礼金修改履历表：记录礼金的增 / 删 / 改，含操作人与变更内容，便于对账追溯
--   注：gift_id 仅建索引、不建外键指向 gifts，物理删除礼金后履历仍保留可追溯。
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS gift_logs (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '履历主键',
  event_id    BIGINT UNSIGNED NOT NULL                COMMENT '所属事项 id',
  gift_id     BIGINT UNSIGNED DEFAULT NULL            COMMENT '关联礼金 id（删除后存原 id，物理删行仍可追溯）',
  name        VARCHAR(100)    NOT NULL                COMMENT '送礼人姓名（履历快照，与礼金记录解耦）',
  action      VARCHAR(16)     NOT NULL                COMMENT '操作类型：create 新增 / update 修改 / delete 删除',
  content     VARCHAR(1000)   NOT NULL                COMMENT '变更内容可读描述：新增/删除的字段，或「字段：旧值 → 新值」',
  operator    VARCHAR(100)    NOT NULL DEFAULT ''      COMMENT '操作人（前端 x-operator 头，后端已解码）',
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '操作时间',
  PRIMARY KEY (id),
  KEY idx_event_id (event_id),
  KEY idx_gift_id (gift_id),
  CONSTRAINT fk_gift_logs_event FOREIGN KEY (event_id)
    REFERENCES events (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='礼金修改履历';

-- ---------------------------------------------------------------------------
-- 事项设置表：字体 / 单屏数量 / 背景图 / 副屏配置，按事项独立保存（一事项一行）
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS settings (
  event_id      BIGINT UNSIGNED NOT NULL                COMMENT '所属事项 id（主键，一事项一行）',
  display_count TINYINT UNSIGNED NOT NULL DEFAULT 12    COMMENT '单屏展示卡片数量（1-24）',
  font_name     JSON            NOT NULL                COMMENT '姓名字体配置 {family,size,color}',
  font_label    JSON            NOT NULL                COMMENT '标签字体配置 {family,size,color}',
  font_amount   JSON            NOT NULL                COMMENT '金额字体配置 {family,size,color}',
  background    VARCHAR(255)    DEFAULT NULL            COMMENT '背景图 URL（上传存服务器，URL 持久化）',
  guest_config  JSON            DEFAULT NULL            COMMENT '副屏配置 JSON：{wechatQrcode,alipayQrcode,customText}',
  updated_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (event_id),
  CONSTRAINT fk_settings_event FOREIGN KEY (event_id)
    REFERENCES events (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='事项设置';

-- =============================================================================
-- 已部署的旧库升级（若表/列已存在，手动执行以下语句补列；幂等，重复执行报 Duplicate 可忽略）
-- 重复执行时若报「Duplicate column / key」可忽略（或先查 information_schema 判断）。
-- =============================================================================
-- ALTER TABLE events ADD COLUMN is_deleted TINYINT(1) NOT NULL DEFAULT 0 AFTER style;
-- ALTER TABLE events ADD COLUMN deleted_at DATETIME DEFAULT NULL AFTER is_deleted;
-- ALTER TABLE events ADD KEY idx_is_deleted (is_deleted);
-- ALTER TABLE gifts ADD COLUMN remark_data JSON DEFAULT NULL AFTER remark;
-- ALTER TABLE settings ADD COLUMN guest_config JSON DEFAULT NULL AFTER background;
-- 新增表 gift_logs：重新执行 `npm run init-db`（本文件 CREATE TABLE IF NOT EXISTS 会自动建表）即可。
