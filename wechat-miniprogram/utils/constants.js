// 后端 API 地址：部署时改为你的 HTTPS 域名（需在微信公众平台配置 request/uploadFile 合法域名）。
// 本地联调可临时填 http://<电脑IP>:3000，并在开发者工具勾选「不校验合法域名」。
const API_BASE_URL = "https://your-domain.com";

const PAYMENT_TYPES = ["现金", "微信", "支付宝", "其他"];

const DEFAULT_FONT_CONFIG = {
  festive: {
    fontName: { family: "KaiTi", size: 22, color: "#333333" },
    fontLabel: { family: "SimSun", size: 26, color: "#cc0000" },
    fontAmount: { family: "KaiTi", size: 22, color: "#333333" }
  },
  solemn: {
    fontName: { family: "KaiTi", size: 22, color: "#374151" },
    fontLabel: { family: "SimSun", size: 26, color: "#374151" },
    fontAmount: { family: "KaiTi", size: 22, color: "#374151" }
  }
};

const DEFAULT_SETTINGS = (theme = "festive") => ({
  background: "",
  displayCount: 12,
  fontName: DEFAULT_FONT_CONFIG[theme].fontName,
  fontLabel: DEFAULT_FONT_CONFIG[theme].fontLabel,
  fontAmount: DEFAULT_FONT_CONFIG[theme].fontAmount
});

const STORAGE_KEYS = {
  EVENTS: "giftbook.events",
  GIFTS: "giftbook.gifts",
  SETTINGS: "giftbook.settings",
  SESSION: "giftbook.session", // 保留兼容键；解锁态现由 TOKENS 驱动
  TOKENS: "giftbook.tokens" // 按 eventId 存 { token, expireAt }，verify 通过后写入
};

const THEMES = {
  festive: {
    id: "festive",
    name: "喜庆红",
    className: "theme-festive"
  },
  solemn: {
    id: "solemn",
    name: "肃穆灰",
    className: "theme-solemn"
  }
};

module.exports = {
  API_BASE_URL,
  PAYMENT_TYPES,
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  THEMES
};
