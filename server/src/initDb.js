// 初始化表结构: 读取 sql/schema.sql 并在指定数据库内执行（仅建表，不建库）
// 用法: node src/initDb.js  （npm run init-db）
// 注意: 数据库需事先存在：
//   - Docker 部署：由 mysql 容器的 MYSQL_DATABASE 自动创建；
//   - 手动部署：用 root 先 CREATE DATABASE，再用业务用户执行本脚本。
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('./config');

(async () => {
  const conn = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.name,
    multipleStatements: true,
  });
  const sqlPath = path.join(__dirname, '..', 'sql', 'schema.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  await conn.query(sql);
  console.log('Tables initialized for database:', config.db.name);
  await conn.end();
})().catch((e) => {
  console.error('init-db failed:', e.message);
  process.exit(1);
});
