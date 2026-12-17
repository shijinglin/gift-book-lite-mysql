// 小程序端后端 API 封装：统一 wx.request / wx.uploadFile，返回 Promise。
// 后端返回格式：{ code, message, data }，code === 0 视为成功。
const { API_BASE_URL } = require("./constants");

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: API_BASE_URL + path,
      method: options.method || "GET",
      data: options.data,
      header: Object.assign({ "content-type": "application/json" }, options.header || {}),
      success: (res) => {
        const body = res.data || {};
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
    wx.uploadFile({
      url: API_BASE_URL + path,
      filePath,
      name,
      success: (res) => {
        try {
          const body = JSON.parse(res.data);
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

module.exports = { request, upload, API_BASE_URL };
