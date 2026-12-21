// Database backup (NFR-16). Run by hand with `npm run backup`; the server also runs it on a schedule.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { env } from "../src/config/env.js";

export const backupFiles = () =>
  fs.existsSync(env.backupDir) ? fs.readdirSync(env.backupDir).filter((f) => /^abro-.*\.sql\.gz$/.test(f)).sort() : [];
export const latestBackup = () => backupFiles().at(-1) || null;

export async function runBackup() {
  fs.mkdirSync(env.backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = path.resolve(env.backupDir, `abro-${env.db.database}-${stamp}.sql.gz`);
  const tmp = `${file}.partial`;

  const dump = spawn("mysqldump", [
    `--host=${env.db.host}`, `--port=${env.db.port}`, `--user=${env.db.user}`,
    "--single-transaction", "--routines", "--triggers", "--no-tablespaces", env.db.database,
  ], { env: { ...process.env, MYSQL_PWD: env.db.password }, stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  dump.stderr.on("data", (d) => (stderr += d));
  const exited = new Promise((resolve, reject) => {
    dump.on("error", (e) => reject(new Error(`Could not run mysqldump (${e.message}). Install the MySQL client tools.`)));
    dump.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`mysqldump failed: ${stderr.trim()}`))));
  });

  try {
    await Promise.all([pipeline(dump.stdout, zlib.createGzip(), fs.createWriteStream(tmp)), exited]);
    fs.renameSync(tmp, file);               // only a complete backup gets the final name
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  pruneOld();
  return file;
}

function pruneOld() {
  const limit = Date.now() - env.backupKeepDays * 24 * 3600 * 1000;
  for (const f of backupFiles()) {
    const p = path.resolve(env.backupDir, f);
    if (fs.statSync(p).mtimeMs < limit) fs.rmSync(p);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runBackup().then((f) => console.log(`Backup saved: ${f}`)).catch((e) => { console.error(e.message); process.exit(1); });
}
