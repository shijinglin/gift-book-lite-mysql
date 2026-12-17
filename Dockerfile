# syntax=docker/dockerfile:1
# gift-book-lite 应用镜像：Node 后端 + 同域托管的前端静态资源
# 构建上下文必须是项目根目录（镜像内需包含 index.html 与 dist/）

FROM node:20-alpine

WORKDIR /app

# 1) 先复制依赖清单并安装，利用 Docker 层缓存（仅 package 变化时重装）
COPY server/package*.json /app/server/
RUN cd /app/server && npm install --omit=dev

# 2) 复制后端源码
COPY server/ /app/server/

# 3) 复制前端（后端 Express 同域托管：index.html + dist/ + 副屏 guest-screen.html）
COPY index.html /app/index.html
COPY guest-screen.html /app/guest-screen.html
COPY dist/ /app/dist/

# 4) 确保上传目录存在（运行时由 docker 卷挂载覆盖，容器内仍需有该路径）
RUN mkdir -p /app/server/uploads

ENV HOST=0.0.0.0 \
    PORT=3000 \
    NODE_ENV=production

EXPOSE 3000

WORKDIR /app/server
CMD ["node", "src/index.js"]
