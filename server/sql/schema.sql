-- gift-book-lite MySQL schema（仅建表，不建库）
--
-- 数据库需事先存在：
--   - Docker 部署：由 mysql 容器的 MYSQL_DATABASE 环境变量自动创建；
--   - 手动部署（root）：先执行
--       CREATE DATABASE IF NOT EXISTS app_giftbook
--         DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
--     再用业务用户执行：mysql -u <user> -p app_giftbook < sql/schema.sql

-- 事项
CREATE TABLE IF NOT EXISTS events (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(100)    NOT NULL,
  password_hash VARCHAR(64)     NOT NULL,
  style         VARCHAR(16)     NOT NULL DEFAULT 'festive',
  created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 礼金记录
CREATE TABLE IF NOT EXISTS gifts (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id    BIGINT UNSIGNED NOT NULL,
  name        VARCHAR(100)    NOT NULL,
  amount      DECIMAL(12,2)   NOT NULL,
  type        VARCHAR(16)     NOT NULL DEFAULT '现金',
  remark      VARCHAR(255)    NOT NULL DEFAULT '',
  remark_data JSON            DEFAULT NULL,
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_event_id (event_id),
  CONSTRAINT fk_gifts_event FOREIGN KEY (event_id)
    REFERENCES events (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 事项设置（字体 / 展示数量 / 背景图 URL / 副屏配置）
CREATE TABLE IF NOT EXISTS settings (
  event_id      BIGINT UNSIGNED NOT NULL,
  display_count TINYINT UNSIGNED NOT NULL DEFAULT 12,
  font_name     JSON            NOT NULL,
  font_label    JSON            NOT NULL,
  font_amount   JSON            NOT NULL,
  background    VARCHAR(255)    DEFAULT NULL,
  guest_config  JSON            DEFAULT NULL,
  updated_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (event_id),
  CONSTRAINT fk_settings_event FOREIGN KEY (event_id)
    REFERENCES events (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 已部署的旧库升级（若表已存在，手动执行以下语句补列）：
-- ALTER TABLE gifts ADD COLUMN remark_data JSON DEFAULT NULL AFTER remark;
-- ALTER TABLE settings ADD COLUMN guest_config JSON DEFAULT NULL AFTER background;
