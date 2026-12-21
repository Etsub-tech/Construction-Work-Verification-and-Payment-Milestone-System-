import { env } from "../config/env.js";

// In production every request must arrive over HTTPS (NFR-08). Plain HTTP is redirected.
export function httpsOnly(req, res, next) {
  if (!env.isProd || req.secure) return next();
  if (req.method === "GET" || req.method === "HEAD") {
    const host = (req.headers.host || "").replace(/:\d+$/, "");
    const port = env.trustProxy ? "" : `:${env.httpsPort}`;
    return res.redirect(301, `https://${host}${port}${req.originalUrl}`);
  }
  res.status(403).json({ success: false, message: "HTTPS is required." });
}
