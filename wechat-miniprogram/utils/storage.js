const { STORAGE_KEYS } = require("./constants");
const api = require("./api");

// ==================== 数据 Store：走后端 MySQL API（异步） ====================

class EventStore {
  list() {
    return api.request("/api/events");
  }

  find(id) {
    return api.request(`/api/events/${id}`);
  }

  add(event) {
    return api.request("/api/events", {
      method: "POST",
      data: {
        name: event.name,
        style: event.style || "festive",
        passwordHash: event.passwordHash || ""
      }
    });
  }

  update(event) {
    return api.request(`/api/events/${event.id}`, {
      method: "PUT",
      data: event
    });
  }

  remove(id) {
    return api.request(`/api/events/${id}`, { method: "DELETE" });
  }
}

class GiftStore {
  list(eventId) {
    return api.request(`/api/events/${eventId}/gifts`);
  }

  add(eventId, gift) {
    return api.request("/api/gifts", {
      method: "POST",
      data: {
        eventId,
        name: gift.name,
        amount: Number(gift.amount),
        type: gift.type || "现金",
        remark: gift.remark || ""
      }
    });
  }

  update(eventId, gift) {
    return api.request(`/api/gifts/${gift.id}`, {
      method: "PUT",
      data: {
        eventId,
        name: gift.name,
        amount: Number(gift.amount),
        type: gift.type,
        remark: gift.remark
      }
    });
  }

  remove(eventId, giftId) {
    return api.request(`/api/gifts/${giftId}`, { method: "DELETE" });
  }

  // 删除事项时由后端外键 ON DELETE CASCADE 级联清理，空实现兼容调用顺序
  removeByEvent(eventId) {
    return Promise.resolve(true);
  }
}

class SettingStore {
  get(eventId) {
    return api.request(`/api/events/${eventId}/settings`);
  }

  save(eventId, settings) {
    return api.request(`/api/events/${eventId}/settings`, {
      method: "PUT",
      data: settings
    });
  }

  // 删除事项时由后端级联清理，空实现兼容
  remove(eventId) {
    return Promise.resolve(true);
  }
}

// ==================== 会话 Store：仅客户端本地（不上云） ====================

class BaseStore {
  constructor(key, fallback) {
    this.key = key;
    this.fallback = fallback;
    this.cache = null;
  }

  _ensure() {
    if (this.cache !== null) return this.cache;
    try {
      const value = wx.getStorageSync(this.key);
      if (value !== "" && value !== null && value !== undefined) {
        this.cache = value;
        return this.cache;
      }
    } catch (error) {
      console.warn(`Failed to read storage ${this.key}:`, error);
    }
    this.cache = typeof this.fallback === "function" ? this.fallback() : this._clone(this.fallback);
    return this.cache;
  }

  _write(value) {
    this.cache = value;
    wx.setStorageSync(this.key, value);
    return value;
  }

  _clone(value) {
    return value === undefined ? value : JSON.parse(JSON.stringify(value));
  }
}

class SessionStore extends BaseStore {
  constructor() {
    super(STORAGE_KEYS.SESSION, () => ({}));
  }

  isUnlocked(eventId) {
    const data = this._ensure();
    return Boolean(data[eventId]);
  }

  unlock(eventId) {
    const data = this._ensure();
    data[eventId] = true;
    this._write(data);
  }

  lock(eventId) {
    const data = this._ensure();
    delete data[eventId];
    this._write(data);
  }
}

module.exports = {
  EventStore,
  GiftStore,
  SettingStore,
  SessionStore
};
