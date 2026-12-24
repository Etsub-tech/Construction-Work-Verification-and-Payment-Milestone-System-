import "dotenv/config";

const isProd = process.env.NODE_ENV === "production";

export const env = {
  isProd,
  port: Number(process.env.PORT) || 5000,
  httpsPort: Number(process.env.HTTPS_PORT) || 5443,
  corsOrigin: process.env.CORS_ORIGIN || "http://localhost:5173",
  trustProxy: process.env.TRUST_PROXY === "true",
  sslKeyPath: process.env.SSL_KEY_PATH || "",
  sslCertPath: process.env.SSL_CERT_PATH || "",
  jwtSecret: process.env.JWT_SECRET || "",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "8h",
  db: {
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "abro",
  },
  backupDir: process.env.BACKUP_DIR || "./backups",
  backupCron: process.env.BACKUP_CRON || "0 2 * * *",
  backupKeepDays: Number(process.env.BACKUP_KEEP_DAYS) || 30,
};

// Fail at start-up, not at the first request, if the secret is missing or weak.
export function checkEnv() {
  if (env.jwtSecret.length < 32) {
    throw new Error("JWT_SECRET is missing or shorter than 32 characters. Set it in backend/.env");
  }
}
