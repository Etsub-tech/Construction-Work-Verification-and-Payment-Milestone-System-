// Restore a backup:  npm run restore -- <backup-file> [target-database]
// Without a target it restores INTO the live database (replacing its tables). Stop the server first.
import { spawn } from "node:child_process";
import fs from "node:fs";
import zlib from "node:zlib";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { env } from "../src/config/env.js";

export async function restoreBackup(file, targetDb = env.db.database) {
  if (!fs.existsSync(file)) throw new Error(`Backup file not found: ${file}`);
  const mysql = spawn("mysql", [
    `--host=${env.db.host}`, `--port=${env.db.port}`, `--user=${env.db.user}`, targetDb,
  ], { env: { ...process.env, MYSQL_PWD: env.db.password }, stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  mysql.stderr.on("data", (d) => (stderr += d));
  const exited = new Promise((resolve, reject) => {
    mysql.on("error", (e) => reject(new Error(`Could not run mysql (${e.message}). Install the MySQL client tools.`)));
    mysql.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`Restore failed: ${stderr.trim()}`))));
  });
  await Promise.all([pipeline(fs.createReadStream(file), zlib.createGunzip(), mysql.stdin), exited]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, target] = process.argv.slice(2);
  if (!file) { console.error("Usage: npm run restore -- <backup.sql.gz> [target-database]"); process.exit(1); }
  restoreBackup(file, target).then(() => console.log(`Restored ${file} into ${target || env.db.database}`)).catch((e) => { console.error(e.message); process.exit(1); });
}
