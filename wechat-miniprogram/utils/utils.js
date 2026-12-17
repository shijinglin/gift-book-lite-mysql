const { DEFAULT_SETTINGS } = require("./constants");
const sha256 = require("./sha256");

const Utils = {
  // 与 Web 端 crypto.subtle SHA-256 hex 一致，用于事项密码哈希（Web / 小程序两端互通）
  sha256(input = "") {
    return sha256(input);
  },

  simpleHash(input = "") {
    const str = String(input);
    let hash = 0;
    for (let i = 0; i < str.length; i += 1) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return `h${Math.abs(hash)}`;
  },

  formatCurrency(amount) {
    const value = Number(amount) || 0;
    return `¥${value.toFixed(2)}`;
  },

  formatPlainAmount(amount) {
    const value = Number(amount) || 0;
    return `${Math.round(value)}`;
  },

  formatDateTime(value) {
    if (!value) return "-";
    const date = new Date(value);
    const pad = (n) => n.toString().padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
      date.getMinutes()
    )}:${pad(date.getSeconds())}`;
  },

  amountToChinese(amount) {
    const n = Number(amount);
    if (!n) return "零元整";
    const fraction = ["角", "分"];
    const digit = ["零", "壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖"];
    const unit = [["元", "万", "亿", "兆"], ["", "拾", "佰", "仟"]];
    let num = Math.abs(n);
    let s = "";
    fraction.forEach((item, index) => {
      s += (digit[Math.floor(num * 10 * Math.pow(10, index)) % 10] + item).replace(/零./, "");
    });
    s = s || "整";
    num = Math.floor(num);
    for (let i = 0; i < unit[0].length && num > 0; i += 1) {
      let p = "";
      for (let j = 0; j < unit[1].length && num > 0; j += 1) {
        p = digit[num % 10] + unit[1][j] + p;
        num = Math.floor(num / 10);
      }
      s = p.replace(/(零.)*零$/, "").replace(/^$/, "零") + unit[0][i] + s;
    }
    return (n < 0 ? "负" : "") + s.replace(/(零.)*零元/, "元").replace(/(零.)+/g, "零").replace(/^整$/, "零元整");
  },

  normalizeTheme(style) {
    return style === "solemn" ? "solemn" : "festive";
  },

  clampFontSize(value, fallback) {
    const numeric = Number(String(value || "").toString().replace(/px/gi, ""));
    if (!Number.isFinite(numeric)) return fallback;
    return Math.min(96, Math.max(14, numeric));
  },

  normalizeFontConfig(config = {}, fallback = DEFAULT_SETTINGS().fontName) {
    return {
      family: config.family || fallback.family,
      size: this.clampFontSize(config.size ?? fallback.size, fallback.size),
      color: config.color || fallback.color
    };
  },

  createDefaultSettings(theme = "festive") {
    const defaults = DEFAULT_SETTINGS(theme);
    return {
      ...defaults,
      fontName: { ...defaults.fontName },
      fontLabel: { ...defaults.fontLabel },
      fontAmount: { ...defaults.fontAmount }
    };
  }
};

module.exports = Utils;
