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
  SESSION: "giftbook.session"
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
  PAYMENT_TYPES,
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  THEMES
};
