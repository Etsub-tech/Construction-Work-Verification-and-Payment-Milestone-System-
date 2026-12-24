import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import { env, checkEnv } from "./config/env.js";
import { createApp } from "./app.js";
import { pool } from "./config/db.js";
import { startBackupJob } from "./jobs/backupJob.js";

checkEnv();
const app = createApp();

await pool.query("SELECT 1");   // fail early if MySQL is unreachable
console.log("MySQL connected.");

if (env.isProd && !env.trustProxy) {
  // HTTPS in production (NFR-08): serve on the HTTPS port; the HTTP port only redirects.
  if (!env.sslKeyPath || !env.sslCertPath) throw new Error("Production needs SSL_KEY_PATH and SSL_CERT_PATH (or TRUST_PROXY=true behind an HTTPS proxy).");
  https.createServer({ key: fs.readFileSync(env.sslKeyPath), cert: fs.readFileSync(env.sslCertPath) }, app)
    .listen(env.httpsPort, () => console.log(`HTTPS on :${env.httpsPort}`));
  http.createServer(app).listen(env.port, () => console.log(`HTTP :${env.port} redirects to HTTPS`));
} else {
  app.listen(env.port, () => console.log(`API on http://localhost:${env.port}${env.isProd ? " (behind an HTTPS proxy)" : ""}`));
}

startBackupJob();
