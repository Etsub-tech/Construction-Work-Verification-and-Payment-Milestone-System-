import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { pool } from "../config/db.js";
import { authenticate, signToken } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { checkPassword, hashPassword, passwordProblem } from "../utils/password.js";
import { AppError, unauthorized, badRequest } from "../utils/AppError.js";
import { ok, wrap } from "../utils/respond.js";

export const publicAuth = Router();   // no token needed
export const privateAuth = Router();  // token needed

const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, role: u.role,
  projectId: u.project_id ?? u.projectId ?? null,
  mustChangePassword: !!(u.must_change_password ?? u.mustChangePassword),
});

// A real hash to compare against when the email does not exist, so timing does not reveal valid emails
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ success: false, message: "Too many login attempts. Try again in 15 minutes." }),
});

// POST /api/auth/login: email + password, only for active accounts (ACC-01)
publicAuth.post("/login", loginLimiter,
  validate({ email: { type: "email", required: true, label: "Email" }, password: { type: "string", required: true, max: 200, label: "Password" } }),
  wrap(async (req, res) => {
    const { email, password } = req.valid;
    const [rows] = await pool.query("SELECT * FROM users WHERE email = ?", [email]);
    const u = rows[0];
    const matches = await checkPassword(password, u ? u.password_hash : DUMMY_HASH);
    if (!u || !matches) throw unauthorized("Wrong email or password.");
    if (!u.is_active) throw new AppError(403, "This account is disabled. Contact the Head Engineer.");
    ok(res, { token: signToken(u), user: publicUser(u) }, "Logged in.");
  }));

// GET /api/auth/me
privateAuth.get("/me", wrap(async (req, res) => ok(res, { user: publicUser(req.user) })));

// POST /api/auth/change-password: used at first login (temporary password) and any time later (ACC-05)
privateAuth.post("/change-password",
  validate({ currentPassword: { type: "string", required: true, label: "Current password" }, newPassword: { type: "string", required: true, label: "New password" } }),
  wrap(async (req, res) => {
    const { currentPassword, newPassword } = req.valid;
    const [rows] = await pool.query("SELECT password_hash FROM users WHERE id = ?", [req.user.id]);
    if (!(await checkPassword(currentPassword, rows[0].password_hash))) throw badRequest("Current password is wrong.");
    const problem = passwordProblem(newPassword);
    if (problem) throw badRequest(problem);
    if (newPassword === currentPassword) throw badRequest("The new password must be different from the current one.");
    await pool.query("UPDATE users SET password_hash = ?, must_change_password = 0, password_changed_at = NOW() WHERE id = ?",
      [await hashPassword(newPassword), req.user.id]);
    // New token: older tokens stop working because the password changed
    const token = signToken({ id: req.user.id, role: req.user.role });
    ok(res, { token, user: publicUser({ ...req.user, mustChangePassword: false }) }, "Password changed.");
  }));
