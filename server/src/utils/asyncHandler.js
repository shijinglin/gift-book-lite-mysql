// 将 async 路由错误统一交给 Express 错误中间件
module.exports = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
