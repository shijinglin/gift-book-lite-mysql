// 小程序端后端 API 封装：统一 wx.request / wx.uploadFile，返回 Promise。
// 后端返回格式：{ code, message, data }，code === 0 视为成功。
// 鉴权：verify 通过后由页面调用 setAuthToken 激活当前事项 token，
//       后续 request / upload 自动携带 x-auth-token；401/403 时清 token 并通知上层重新验证。
const { API_BASE_URL } = require("./constants");

let authToken = ""; // 当前激活事项的访问 token
let authExpiredCallback = null;

function setAuthToken(token) {
  authToken = token || "";
}

function clearAuthToken() {
  authToken = "";
}

function getAuthToken() {
  return authToken;
}

// 注册鉴权失效回调（token 过期 / 事项不匹配时触发），页面用于清理解锁态并提示重验
function onAuthExpired(cb) {
  authExpiredCallback = typeof cb === "function" ? cb : null;
}

// 鉴权失效：清掉当前 token，避免后续请求继续带失效 token；通知上层
function handleAuthExpired() {
  if (!authToken) return;
  authToken = "";
  if (authExpiredCallback) authExpiredCallback();
}

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const header = Object.assign({ "content-type": "application/json" }, options.header || {});
    if (authToken) header["x-auth-token"] = authToken;
    wx.request({
      url: API_BASE_URL + path,
      method: options.method || "GET",
      data: options.data,
      header,
      success: (res) => {
        const body = res.data || {};
        // 401 未授权 / 403 事项不匹配：鉴权失效，清 token 让上层重新验证
        if (res.statusCode === 401 || res.statusCode === 403) {
          handleAuthExpired();
          reject(new Error(body.message || "授权已过期或未授权，请重新验证"));
          return;
        }
        if (res.statusCode >= 200 && res.statusCode < 300 && body.code === 0) {
          resolve(body.data);
        } else {
          reject(new Error(body.message || `请求失败(${res.statusCode})`));
        }
      },
      fail: (err) => reject(new Error((err && err.errMsg) || "网络请求失败"))
    });
  });
}

function upload(path, filePath, name = "file") {
  return new Promise((resolve, reject) => {
    const header = {};
    if (authToken) header["x-auth-token"] = authToken;
    wx.uploadFile({
      url: API_BASE_URL + path,
      filePath,
      name,
      header,
      success: (res) => {
        try {
          const body = JSON.parse(res.data);
          if (res.statusCode === 401 || res.statusCode === 403) {
            handleAuthExpired();
            reject(new Error(body.message || "授权已过期或未授权，请重新验证"));
            return;
          }
          if (res.statusCode >= 200 && res.statusCode < 300 && body.code === 0) {
            resolve(body.data);
          } else {
            reject(new Error(body.message || "上传失败"));
          }
        } catch (e) {
          reject(new Error("上传响应解析失败"));
        }
      },
      fail: (err) => reject(new Error((err && err.errMsg) || "上传失败"))
    });
  });
}

module.exports = {
  request,
  upload,
  API_BASE_URL,
  setAuthToken,
  clearAuthToken,
  getAuthToken,
  onAuthExpired
};
