import cron from "node-cron";
import fs from "node:fs";
import path from "node:path";
import { env } from "../config/env.js";
import { runBackup, latestBackup } from "../../scripts/backup.js";

// Automatic backup at least every 24 hours (NFR-16).
export function startBackupJob() {
  if (!cron.validate(env.backupCron)) throw new Error(`BACKUP_CRON is not a valid cron expression: ${env.backupCron}`);
  const safely = async (why) => {
    try { const f = await runBackup(); console.log(`Backup (${why}) saved: ${f}`); }
    catch (e) { console.error("BACKUP FAILED:", e.message); }
  };
  cron.schedule(env.backupCron, () => safely("scheduled"));

  // If the server was off for a while, do not wait for the next schedule: back up now if the last one is over 24h old.
  const last = latestBackup();
  const ageMs = last ? Date.now() - fs.statSync(path.resolve(env.backupDir, last)).mtimeMs : Infinity;
  if (ageMs > 24 * 3600 * 1000) safely("catch-up");
  console.log(`Backups: ${env.backupCron} -> ${path.resolve(env.backupDir)}`);
}
