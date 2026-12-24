import jwt from "jsonwebtoken";
import { pool } from "../config/db.js";
import { env } from "../config/env.js";
import { roleCan } from "../config/permissions.js";
import { unauthorized, forbidden, AppError } from "../utils/AppError.js";
import { wrap } from "../utils/respond.js";

export const signToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

// Paths (relative to /api) a user may call while still on a temporary password
const ALLOWED_WHILE_TEMP = new Set(["/auth/me", "/auth/change-password"]);

// Every route except login uses this (ACC-01). The user is re-read from the database on each
// request, so disabling an account, or changing its role, takes effect immediately.
export const authenticate = wrap(async (req, _res, next) => {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) throw unauthorized("Please log in.");

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw unauthorized("Your session has expired. Please log in again.");
  }

  const [rows] = await pool.query(
    `SELECT id, name, email, role, project_id, is_active, must_change_password,
            UNIX_TIMESTAMP(password_changed_at) AS pwd_ts
       FROM users WHERE id = ?`, [payload.sub]);
  const u = rows[0];
  if (!u) throw unauthorized("Your session has expired. Please log in again.");
  if (!u.is_active) throw new AppError(403, "This account is disabled. Contact the Head Engineer.");
  if (payload.iat < u.pwd_ts) throw unauthorized("Your password changed. Please log in again.");

  req.user = { id: u.id, name: u.name, email: u.email, role: u.role, projectId: u.project_id, mustChangePassword: !!u.must_change_password };

  if (req.user.mustChangePassword && !ALLOWED_WHILE_TEMP.has(req.path)) {
    throw new AppError(403, "You must set your own password before continuing.", { code: "PASSWORD_CHANGE_REQUIRED" });
  }
  next();
});

// Role check (ACC-04, NFR-06): authorize("accounts.manage") allows only the roles in config/permissions.js
export const authorize = (permission) => (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (!roleCan(req.user.role, permission)) return next(forbidden("Your role is not allowed to do this."));
  next();
};
