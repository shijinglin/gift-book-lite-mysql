const Utils = require("../../utils/utils");
const { PAYMENT_TYPES, THEMES } = require("../../utils/constants");
const { EventStore, GiftStore, SettingStore, SessionStore } = require("../../utils/storage");
const api = require("../../utils/api");

const eventStore = new EventStore();
const giftStore = new GiftStore();
const settingStore = new SettingStore();
const sessionStore = new SessionStore();

const PAYMENT_OPTIONS = [{ label: "所有收款方式", value: "all" }, ...PAYMENT_TYPES.map((label) => ({ label, value: label }))];

const SORT_OPTIONS = [
  { label: "默认排序", value: "default" },
  { label: "按时间倒序", value: "time-desc" },
  { label: "按金额升序", value: "amount-asc" },
  { label: "按金额降序", value: "amount-desc" }
];

Page({
  data: {
    isLoading: true,
    themeClass: "theme-festive",
    backgroundStyle: "",
    events: [],
    unlockedEvents: {},
    selectedEventId: "",
    currentEvent: null,
    gifts: [],
    filteredGifts: [],
    stats: { totalPeople: 0, totalAmount: 0, totalAmountText: "¥0.00" },
    paymentStats: [],
    filters: { search: "", payment: "all", sort: "default" },
    paymentOptions: PAYMENT_OPTIONS,
    sortOptions: SORT_OPTIONS,
    paymentTypes: PAYMENT_TYPES,
    paymentIndex: 0,
    sortIndex: 0,
    ui: {
      showEventPanel: false,
      showEventForm: false,
      showGiftForm: false,
      showGiftDetail: false,
      showSettings: false,
      showStats: false
    },
    eventForm: { id: "", name: "", password: "", style: "festive" },
    giftForm: { id: "", name: "", amount: "", type: "现金", remark: "" },
    giftDetail: null,
    settingsForm: Utils.createDefaultSettings(),
    highlightGiftId: "",
    passwordModal: { visible: false, message: "", value: "", error: "" }
  },

  async onLoad() {
    this.passwordHandler = null;
    this.highlightTimer = null;
    // 后端返回 401/403 时（token 过期 / 事项不匹配）：清理当前事项解锁态，提示重新验证
    api.onAuthExpired(() => {
      const { currentEvent } = this.data;
      if (currentEvent) {
        sessionStore.lock(currentEvent.id);
        this.setData({ [`unlockedEvents.${currentEvent.id}`]: false });
      }
      wx.showToast({ title: "授权已过期，请重新验证", icon: "none" });
    });
    await this.bootstrap();
  },

  onUnload() {
    if (this.highlightTimer) {
      clearTimeout(this.highlightTimer);
    }
  },

  async bootstrap() {
    try {
      const events = await eventStore.list();
      const unlocked = {};
      events.forEach((evt) => {
        unlocked[evt.id] = sessionStore.isUnlocked(evt.id);
      });
      this.setData({ events, unlockedEvents: unlocked, isLoading: false });
      if (events.length) {
        this.selectEvent(events[0].id, { auto: true });
      }
    } catch (error) {
      this.setData({ isLoading: false });
      wx.showToast({ title: (error && error.message) || "加载失败", icon: "none" });
    }
  },

  setUI(patch) {
    this.setData({ ui: { ...this.data.ui, ...patch } });
  },

  async selectEvent(eventId, options = {}) {
    const event = await eventStore.find(eventId);
    if (!event) return;
    // 解锁态以「持有该事项未过期 token」为准（后端不返回 passwordHash，不再做前端本地比对）
    if (!sessionStore.isUnlocked(eventId)) {
      this.promptUnlock(event);
      return;
    }
    // 已解锁：激活该事项 token 后再加载数据（gift/settings 接口均需鉴权）
    api.setAuthToken(sessionStore.getToken(eventId));
    this.loadEventData(eventId);
  },

  async loadEventData(eventId) {
    const event = await eventStore.find(eventId);
    if (!event) return;
    const gifts = await giftStore.list(eventId);
    const settings = (await settingStore.get(eventId)) || Utils.createDefaultSettings(event.style);
    const themeKey = Utils.normalizeTheme(event.style);
    const themeClass = (THEMES[themeKey] && THEMES[themeKey].className) || THEMES.festive.className;
    const backgroundStyle = settings.background ? `background-image:url(${settings.background});background-size:cover;` : "";
    this.setData(
      {
        currentEvent: event,
        selectedEventId: eventId,
        gifts,
        settingsForm: { ...settings },
        themeClass,
        backgroundStyle
      },
      () => {
        this.recomputeDerivedState();
      }
    );
  },

  recomputeDerivedState() {
    const { gifts, filters } = this.data;
    let filtered = [...gifts];
    if (filters.search && filters.search.trim()) {
      const term = filters.search.trim();
      filtered = filtered.filter((gift) => gift.name.includes(term) || (gift.remark && gift.remark.includes(term)));
    }
    if (filters.payment !== "all") {
      filtered = filtered.filter((gift) => gift.type === filters.payment);
    }
    switch (filters.sort) {
      case "time-desc":
        filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        break;
      case "amount-asc":
        filtered.sort((a, b) => Number(a.amount) - Number(b.amount));
        break;
      case "amount-desc":
        filtered.sort((a, b) => Number(b.amount) - Number(a.amount));
        break;
      default:
        filtered.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    }
    const decorated = filtered.map((gift) => ({
      ...gift,
      amountText: Utils.formatCurrency(gift.amount),
      amountPlain: Utils.formatPlainAmount(gift.amount),
      chineseAmount: Utils.amountToChinese(gift.amount),
      createdText: Utils.formatDateTime(gift.createdAt)
    }));
    const totalAmount = filtered.reduce((sum, gift) => sum + Number(gift.amount || 0), 0);
    const paymentStats = PAYMENT_TYPES.map((type) => ({
      type,
      total: filtered.filter((gift) => gift.type === type).reduce((sum, gift) => sum + Number(gift.amount || 0), 0),
      totalText: ""
    }));
    paymentStats.unshift({
      type: "所有收款方式",
      total: totalAmount,
      totalText: ""
    });
    paymentStats.forEach((stat) => {
      stat.totalText = Utils.formatCurrency(stat.total);
    });
    const stats = {
      totalPeople: filtered.length,
      totalAmount,
      totalAmountText: Utils.formatCurrency(totalAmount)
    };
    const paymentIndex = this.data.paymentOptions.findIndex((option) => option.value === filters.payment);
    const sortIndex = this.data.sortOptions.findIndex((option) => option.value === filters.sort);
    this.setData({
      filteredGifts: decorated,
      stats,
      paymentStats,
      paymentIndex: paymentIndex >= 0 ? paymentIndex : 0,
      sortIndex: sortIndex >= 0 ? sortIndex : 0
    });
  },

  handleSearchInput(e) {
    this.setData({ "filters.search": e.detail.value || "" }, () => this.recomputeDerivedState());
  },

  handlePaymentChange(e) {
    const index = Number(e.detail.value);
    const selected = this.data.paymentOptions[index];
    const value = selected ? selected.value : "all";
    this.setData({ "filters.payment": value }, () => this.recomputeDerivedState());
  },

  handleSortChange(e) {
    const index = Number(e.detail.value);
    const selected = this.data.sortOptions[index];
    const value = selected ? selected.value : "default";
    this.setData({ "filters.sort": value }, () => this.recomputeDerivedState());
  },

  toggleEventPanel() {
    this.setUI({ showEventPanel: !this.data.ui.showEventPanel });
  },

  promptUnlock(event) {
    this.openPasswordModal({
      message: `请输入【${event.name}】的管理密码`,
      onSubmit: async (value) => {
        // 调后端 verify 校验密码，成功后签发 token（与 Web 端契约一致：前端传 SHA-256 hex）
        const data = await api.request(`/api/events/${event.id}/verify`, {
          method: "POST",
          data: { passwordHash: Utils.sha256(value) }
        });
        sessionStore.setToken(event.id, data.token, data.expireAt);
        api.setAuthToken(data.token);
        this.setData({ [`unlockedEvents.${event.id}`]: true });
        await this.loadEventData(event.id);
      }
    });
  },

  ensureUnlocked(event, message) {
    if (!event || this.data.unlockedEvents[event.id]) {
      // 已标记解锁：确保 token 已激活（处理从 storage 恢复但 api 层尚未激活的场景）
      if (event) api.setAuthToken(sessionStore.getToken(event.id) || api.getAuthToken());
      return Promise.resolve(true);
    }
    return new Promise((resolve, reject) => {
      this.openPasswordModal({
        message: message || `请输入【${event.name}】的管理密码`,
        onSubmit: async (value) => {
          const data = await api.request(`/api/events/${event.id}/verify`, {
            method: "POST",
            data: { passwordHash: Utils.sha256(value) }
          });
          sessionStore.setToken(event.id, data.token, data.expireAt);
          api.setAuthToken(data.token);
          this.setData({ [`unlockedEvents.${event.id}`]: true });
          resolve(true);
        },
        onCancel: () => reject(new Error("cancelled"))
      });
    });
  },

  openEventForm(event) {
    const form = event
      ? { id: event.id, name: event.name, password: "", style: Utils.normalizeTheme(event.style) }
      : { id: "", name: "", password: "", style: "festive" };
    this.setData({ eventForm: form });
    this.setUI({ showEventForm: true });
  },

  handleAddEventTap() {
    this.openEventForm();
  },

  handleEventFormClose() {
    this.setUI({ showEventForm: false });
  },

  async handleEditEventTap(e) {
    const event = await eventStore.find(e.currentTarget.dataset.id);
    if (event) {
      this.openEventForm(event);
    }
  },

  handleEventFormInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`eventForm.${field}`]: e.detail.value });
  },

  handleEventStyleChange(e) {
    this.setData({ "eventForm.style": e.detail.value });
  },

  async saveEvent() {
    const form = this.data.eventForm;
    const name = form.name.trim();
    if (!name) {
      wx.showToast({ title: "请输入事项名称", icon: "none" });
      return;
    }
    const style = Utils.normalizeTheme(form.style);
    try {
      if (form.id) {
        const current = await eventStore.find(form.id);
        if (!current) return;
        // 编辑事项需鉴权：先验证管理密码（PUT /api/events/:id 受 requireAuth 保护）
        await this.ensureUnlocked(current, "请输入密码以修改此事项");
        const payload = {
          ...current,
          name,
          style,
          passwordHash: form.password ? Utils.sha256(form.password) : current.passwordHash
        };
        await eventStore.update(payload);
        const events = await eventStore.list();
        this.setData({ events });
        if (this.data.selectedEventId === form.id) {
          this.loadEventData(form.id);
        }
      } else {
        const passwordHash = form.password ? Utils.sha256(form.password) : "";
        const newEvent = await eventStore.add({ name, style, passwordHash });
        const events = await eventStore.list();
        this.setData({ events });
        // 新建成功后用刚设置的密码自动验证拿 token，避免要求用户重复输入
        try {
          const data = await api.request(`/api/events/${newEvent.id}/verify`, {
            method: "POST",
            data: { passwordHash }
          });
          sessionStore.setToken(newEvent.id, data.token, data.expireAt);
          api.setAuthToken(data.token);
          this.setData({ [`unlockedEvents.${newEvent.id}`]: true });
        } catch (e) {
          // 自动验证失败时退回手动解锁流程（selectEvent 会再次弹出密码框）
        }
        this.selectEvent(newEvent.id);
      }
      this.setUI({ showEventForm: false });
    } catch (error) {
      wx.showToast({ title: (error && error.message) || "保存失败", icon: "none" });
    }
  },

  async handleDeleteEventTap(e) {
    const eventId = e.currentTarget.dataset.id;
    const event = await eventStore.find(eventId);
    if (!event) return;
    wx.showModal({
      title: "删除事项",
      content: `确定删除【${event.name}】及其礼金记录吗？`,
      success: (res) => {
        if (res.confirm) {
          this.ensureUnlocked(event, "请输入密码以删除此事项")
            .then(async () => {
              await eventStore.remove(eventId);
              await giftStore.removeByEvent(eventId);
              await settingStore.remove(eventId);
              sessionStore.lock(eventId);
              const events = await eventStore.list();
              this.setData({ events });
              if (this.data.selectedEventId === eventId) {
                const nextEvent = events[0];
                if (nextEvent) {
                  this.selectEvent(nextEvent.id);
                } else {
                  this.setData({
                    selectedEventId: "",
                    currentEvent: null,
                    gifts: [],
                    filteredGifts: [],
                    stats: { totalPeople: 0, totalAmount: 0, totalAmountText: "¥0.00" }
                  });
                }
              }
            })
            .catch(() => {});
        }
      }
    });
  },

  handleSelectEvent(e) {
    const eventId = e.currentTarget.dataset.id;
    if (eventId) {
      this.selectEvent(eventId);
    }
  },

  handleAddGiftTap() {
    const { currentEvent } = this.data;
    if (!currentEvent) {
      wx.showToast({ title: "请先创建事项", icon: "none" });
      return;
    }
    this.ensureUnlocked(currentEvent)
      .then(() => {
        this.setData({
          giftForm: { id: "", name: "", amount: "", type: "现金", remark: "" }
        });
        this.setUI({ showGiftForm: true });
      })
      .catch(() => {});
  },

  handleGiftFieldInput(e) {
    const field = e.currentTarget.dataset.field;
    const value = e.detail.value;
    this.setData({ [`giftForm.${field}`]: value });
  },

  handleGiftTypeChange(e) {
    this.setData({ "giftForm.type": e.detail.value });
  },

  async saveGift() {
    const { giftForm, currentEvent } = this.data;
    if (!currentEvent) return;
    const name = giftForm.name.trim();
    const amount = Number(giftForm.amount);
    if (!name) {
      wx.showToast({ title: "请输入姓名", icon: "none" });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      wx.showToast({ title: "金额无效", icon: "none" });
      return;
    }
    try {
      if (giftForm.id) {
        await giftStore.update(currentEvent.id, {
          ...giftForm,
          name,
          amount,
          remark: giftForm.remark && giftForm.remark.trim() ? giftForm.remark.trim() : ""
        });
      } else {
        const newGift = await giftStore.add(currentEvent.id, {
          ...giftForm,
          name,
          amount,
          remark: giftForm.remark && giftForm.remark.trim() ? giftForm.remark.trim() : ""
        });
        this.highlightGift(newGift.id);
      }
      const gifts = await giftStore.list(currentEvent.id);
      this.setData({ gifts });
      this.recomputeDerivedState();
      this.setUI({ showGiftForm: false });
    } catch (error) {
      wx.showToast({ title: (error && error.message) || "保存失败", icon: "none" });
    }
  },

  handleGiftDetailTap(e) {
    const giftId = e.currentTarget.dataset.id;
    const gift = this.data.gifts.find((item) => item.id === giftId);
    if (!gift) return;
    this.setData({
      giftDetail: {
        ...gift,
        amountText: Utils.formatCurrency(gift.amount),
        chineseAmount: Utils.amountToChinese(gift.amount),
        createdText: Utils.formatDateTime(gift.createdAt)
      }
    });
    this.setUI({ showGiftDetail: true });
  },

  handleEditGiftFromDetail() {
    const { giftDetail } = this.data;
    if (!giftDetail) return;
    this.setData({
      giftForm: {
        id: giftDetail.id,
        name: giftDetail.name,
        amount: giftDetail.amount,
        type: giftDetail.type,
        remark: giftDetail.remark
      }
    });
    this.setUI({ showGiftDetail: false, showGiftForm: true });
  },

  handleDeleteGiftFromDetail() {
    const { giftDetail, currentEvent } = this.data;
    if (!giftDetail || !currentEvent) return;
    wx.showModal({
      title: "删除礼金",
      content: `确认删除 ${giftDetail.name} 的礼金记录吗？`,
      success: (res) => {
        if (res.confirm) {
          this.ensureUnlocked(currentEvent, "请输入密码以删除礼金记录")
            .then(async () => {
              await giftStore.remove(currentEvent.id, giftDetail.id);
              const gifts = await giftStore.list(currentEvent.id);
              this.setData({ gifts });
              this.recomputeDerivedState();
              this.setUI({ showGiftDetail: false });
            })
            .catch(() => {});
        }
      }
    });
  },

  handleGiftFormClose() {
    this.setUI({ showGiftForm: false });
  },

  handleEventPanelClose() {
    this.setUI({ showEventPanel: false });
  },

  handleGiftDetailClose() {
    this.setUI({ showGiftDetail: false });
  },

  highlightGift(id) {
    if (!id) return;
    this.setData({ highlightGiftId: id });
    if (this.highlightTimer) {
      clearTimeout(this.highlightTimer);
    }
    this.highlightTimer = setTimeout(() => {
      this.setData({ highlightGiftId: "" });
    }, 1500);
  },

  handleShowStats() {
    if (!this.data.currentEvent) {
      wx.showToast({ title: "请先创建事项", icon: "none" });
      return;
    }
    this.setUI({ showStats: true });
  },

  handleCloseStats() {
    this.setUI({ showStats: false });
  },

  handleShowSettings() {
    const { currentEvent } = this.data;
    if (!currentEvent) {
      wx.showToast({ title: "请先创建事项", icon: "none" });
      return;
    }
    this.ensureUnlocked(currentEvent)
      .then(async () => {
        const settings = (await settingStore.get(currentEvent.id)) || Utils.createDefaultSettings(currentEvent.style);
        this.setData({ settingsForm: { ...settings } });
        this.setUI({ showSettings: true });
      })
      .catch(() => {});
  },

  handleSettingsInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`settingsForm.${field}`]: e.detail.value });
  },

  handleDisplayCountInput(e) {
    const value = Number(e.detail.value);
    const safeValue = Math.max(6, Math.min(24, value || 12));
    this.setData({ "settingsForm.displayCount": safeValue });
  },

  handleBgUpload() {
    const { currentEvent } = this.data;
    if (!currentEvent) {
      wx.showToast({ title: "请先创建事项", icon: "none" });
      return;
    }
    wx.chooseImage({
      count: 1,
      success: async (res) => {
        const filePath = res.tempFilePaths && res.tempFilePaths[0];
        if (!filePath) return;
        try {
          wx.showLoading({ title: "上传中", mask: true });
          const data = await api.upload("/api/upload/background", filePath, "file");
          const url = data && data.url;
          if (!url) throw new Error("上传失败");
          this.setData({
            "settingsForm.background": url,
            backgroundStyle: `background-image:url(${url});background-size:cover;`
          });
          await this.saveSettings({ silent: true });
          wx.showToast({ title: "背景已更新", icon: "success" });
        } catch (error) {
          wx.showToast({ title: (error && error.message) || "上传失败", icon: "none" });
        } finally {
          wx.hideLoading();
        }
      }
    });
  },

  handleSettingsClose() {
    this.setUI({ showSettings: false });
  },

  handleClearBg() {
    this.setData({ "settingsForm.background": "", backgroundStyle: "" });
    this.saveSettings({ silent: true });
  },

  async saveSettings(options = {}) {
    const { currentEvent, settingsForm } = this.data;
    if (!currentEvent) return;
    const safeCount = Math.max(6, Math.min(24, Number(settingsForm.displayCount) || 12));
    const payload = {
      ...settingsForm,
      displayCount: safeCount
    };
    try {
      await settingStore.save(currentEvent.id, payload);
      this.setData({
        settingsForm: payload,
        backgroundStyle: payload.background ? `background-image:url(${payload.background});background-size:cover;` : ""
      });
      if (!options.silent) {
        this.setUI({ showSettings: false });
        wx.showToast({ title: "设置已保存", icon: "success" });
      }
    } catch (error) {
      wx.showToast({ title: (error && error.message) || "保存失败", icon: "none" });
    }
  },

  handleExportExcel() {
    wx.showToast({ title: "请在云函数中实现导出", icon: "none" });
  },

  handleExportPDF() {
    wx.showToast({ title: "请在云函数中实现导出", icon: "none" });
  },

  openPasswordModal(handler) {
    this.passwordHandler = handler;
    this.setData({
      passwordModal: {
        visible: true,
        message: handler.message || "请输入管理密码",
        value: "",
        error: ""
      }
    });
  },

  closePasswordModal() {
    this.setData({
      passwordModal: { visible: false, message: "", value: "", error: "" }
    });
    this.passwordHandler = null;
  },

  handlePasswordInput(e) {
    this.setData({ "passwordModal.value": e.detail.value, "passwordModal.error": "" });
  },

  handlePasswordConfirm() {
    const handler = this.passwordHandler;
    const value = this.data.passwordModal.value;
    if (!handler) {
      this.closePasswordModal();
      return;
    }
    if (!value) {
      this.setData({ "passwordModal.error": "请输入密码" });
      return;
    }
    const submitFn = handler.onSubmit || (() => Promise.resolve());
    Promise.resolve(submitFn(value))
      .then(() => {
        this.closePasswordModal();
      })
      .catch((error) => {
        const message = typeof error === "string" ? error : (error && error.message) || "密码错误";
        this.setData({ "passwordModal.error": message });
      });
  },

  handlePasswordCancel() {
    if (this.passwordHandler && this.passwordHandler.onCancel) {
      this.passwordHandler.onCancel();
    }
    this.closePasswordModal();
  }
});
