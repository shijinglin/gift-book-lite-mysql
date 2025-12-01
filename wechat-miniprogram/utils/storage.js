const { STORAGE_KEYS } = require("./constants");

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

class EventStore extends BaseStore {
  constructor() {
    super(STORAGE_KEYS.EVENTS, () => []);
  }

  list() {
    return this._ensure();
  }

  find(id) {
    return this.list().find((event) => event.id === id);
  }

  add(event) {
    const now = new Date().toISOString();
    const newEvent = {
      id: `evt_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      name: event.name,
      style: event.style || "festive",
      passwordHash: event.passwordHash || "",
      createdAt: now,
      updatedAt: now
    };
    const events = [...this.list(), newEvent];
    this._write(events);
    return newEvent;
  }

  update(event) {
    const events = this.list().map((item) =>
      item.id === event.id
        ? {
            ...item,
            ...event,
            updatedAt: new Date().toISOString()
          }
        : item
    );
    this._write(events);
    return this.find(event.id);
  }

  remove(id) {
    const filtered = this.list().filter((event) => event.id !== id);
    this._write(filtered);
    return filtered;
  }
}

class GiftStore extends BaseStore {
  constructor() {
    super(STORAGE_KEYS.GIFTS, () => ({}));
  }

  list(eventId) {
    const data = this._ensure();
    return data[eventId] ? [...data[eventId]] : [];
  }

  _persist(eventId, gifts) {
    const data = this._ensure();
    data[eventId] = gifts;
    this._write(data);
  }

  add(eventId, gift) {
    const now = new Date().toISOString();
    const newGift = {
      id: `gift_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      eventId,
      name: gift.name,
      amount: Number(gift.amount),
      type: gift.type || "现金",
      remark: gift.remark || "",
      createdAt: now,
      updatedAt: now
    };
    const gifts = [...this.list(eventId), newGift];
    this._persist(eventId, gifts);
    return newGift;
  }

  update(eventId, gift) {
    const gifts = this.list(eventId).map((item) =>
      item.id === gift.id
        ? {
            ...item,
            ...gift,
            amount: Number(gift.amount),
            updatedAt: new Date().toISOString()
          }
        : item
    );
    this._persist(eventId, gifts);
    return gift;
  }

  remove(eventId, giftId) {
    const gifts = this.list(eventId).filter((gift) => gift.id !== giftId);
    this._persist(eventId, gifts);
    return gifts;
  }

  removeByEvent(eventId) {
    const data = this._ensure();
    delete data[eventId];
    this._write(data);
  }
}

class SettingStore extends BaseStore {
  constructor() {
    super(STORAGE_KEYS.SETTINGS, () => ({}));
  }

  get(eventId) {
    const data = this._ensure();
    return this._clone(data[eventId]);
  }

  save(eventId, settings) {
    const data = this._ensure();
    data[eventId] = settings;
    this._write(data);
    return settings;
  }

  remove(eventId) {
    const data = this._ensure();
    delete data[eventId];
    this._write(data);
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
