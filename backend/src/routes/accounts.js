import { Router } from "express";
import { pool, withTransaction } from "../config/db.js";
import { authorize } from "../middleware/auth.js";
import { validate, idParam } from "../middleware/validate.js";
import { hashPassword, makeTemporaryPassword } from "../utils/password.js";
import { badRequest, notFound, conflict } from "../utils/AppError.js";
import { ok, created, wrap, toIso } from "../utils/respond.js";
import { logActivity } from "../services/activityLog.js";

// Account management, Head Engineer only (ACC-02, ACC-03, ACC-05). There is no public sign-up.
const router = Router();
router.use(authorize("accounts.manage"));

const MANAGED_ROLES = ["supervisor", "consultant", "client"];

const shape = (r) => ({
  id: r.id, name: r.name, email: r.email, role: r.role, active: !!r.is_active,
  mustChangePassword: !!r.must_change_password,
  projectId: r.project_id, projectName: r.project_name ?? null, createdAt: toIso(r.created_at),
});

async function loadUser(id, conn = pool) {
  const [rows] = await conn.query(
    `SELECT u.*, p.name AS project_name FROM users u LEFT JOIN projects p ON p.id = u.project_id WHERE u.id = ?`, [id]);
  return rows[0];
}

async function assertProjectExists(projectId, conn = pool) {
  const [rows] = await conn.query("SELECT id FROM projects WHERE id = ?", [projectId]);
  if (!rows.length) throw badRequest("That project does not exist.");
}

// Only supervisors, consultants and clients are managed here. The Head Engineer account is not.
async function loadManaged(id) {
  const u = await loadUser(id);
  if (!u) throw notFound("Account not found.");
  if (u.role === "head") throw badRequest("Head Engineer accounts cannot be changed here.");
  return u;
}

// GET /api/accounts/project-options: id + name of projects, for the "link client to project" drop-down
router.get("/project-options", wrap(async (_req, res) => {
  const [rows] = await pool.query("SELECT id, name FROM projects ORDER BY name");
  ok(res, rows);
}));

// GET /api/accounts?role=&q=&active=
router.get("/", validate({
  role: { type: "enum", values: ["head", ...MANAGED_ROLES] },
  q: { type: "string", max: 100 },
  active: { type: "enum", values: ["true", "false"] },
}, "query"), wrap(async (req, res) => {
  const { role, q, active } = req.valid;
  const where = [], args = [];
  if (role) { where.push("u.role = ?"); args.push(role); }
  if (active) { where.push("u.is_active = ?"); args.push(active === "true" ? 1 : 0); }
  if (q) { where.push("(u.name LIKE ? OR u.email LIKE ?)"); args.push(`%${q}%`, `%${q}%`); }
  const [rows] = await pool.query(
    `SELECT u.*, p.name AS project_name FROM users u LEFT JOIN projects p ON p.id = u.project_id
      ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY u.created_at DESC, u.id DESC LIMIT 500`, args);
  ok(res, rows.map(shape));
}));

// POST /api/accounts: one role each; a client is linked to exactly one project
router.post("/", validate({
  name: { type: "string", required: true, max: 120, label: "Full name" },
  email: { type: "email", required: true, label: "Email" },
  role: { type: "enum", required: true, values: MANAGED_ROLES, label: "Role" },
  projectId: { type: "int", min: 1, label: "Project" },
}), wrap(async (req, res) => {
  const { name, email, role, projectId } = req.valid;
  if (role === "client" && !projectId) throw badRequest("A client account must be linked to a project.");
  if (role !== "client" && projectId) throw badRequest("Only client accounts are linked to a project. Supervisors are assigned to projects separately.");

  const temporaryPassword = makeTemporaryPassword();
  const hash = await hashPassword(temporaryPassword);
  const account = await withTransaction(async (conn) => {
    if (projectId) await assertProjectExists(projectId, conn);
    const [dup] = await conn.query("SELECT id FROM users WHERE email = ?", [email]);
    if (dup.length) throw conflict("An account with this email already exists.");
    const [ins] = await conn.query(
      "INSERT INTO users (name, email, password_hash, role, project_id, must_change_password, created_by) VALUES (?, ?, ?, ?, ?, 1, ?)",
      [name, email, hash, role, projectId ?? null, req.user.id]);
    await logActivity({ userId: req.user.id, action: "account_created", entityType: "user", entityId: ins.insertId, details: { email, role, projectId: projectId ?? null } }, conn);
    return loadUser(ins.insertId, conn);
  });
  // The temporary password is shown ONCE. It is never stored in readable form.
  created(res, { account: shape(account), temporaryPassword }, "Account created. Give the temporary password to the user; they must change it at first login.");
}));

// PATCH /api/accounts/:id: edit name, email and (clients) project
router.patch("/:id", idParam(), validate({
  name: { type: "string", max: 120, label: "Full name" },
  email: { type: "email", label: "Email" },
  projectId: { type: "int", min: 1, label: "Project" },
}), wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { name, email, projectId } = req.valid;
  const u = await loadManaged(id);
  if (projectId && u.role !== "client") throw badRequest("Only client accounts are linked to a project.");
  if (name === undefined && email === undefined && projectId === undefined) throw badRequest("Nothing to change. Send name, email or projectId.");

  const updated = await withTransaction(async (conn) => {
    if (projectId) await assertProjectExists(projectId, conn);
    if (email && email !== u.email) {
      const [dup] = await conn.query("SELECT id FROM users WHERE email = ? AND id <> ?", [email, id]);
      if (dup.length) throw conflict("An account with this email already exists.");
    }
    await conn.query("UPDATE users SET name = ?, email = ?, project_id = ? WHERE id = ?",
      [name ?? u.name, email ?? u.email, projectId ?? u.project_id, id]);
    await logActivity({ userId: req.user.id, action: "account_updated", entityType: "user", entityId: id, details: { name, email, projectId } }, conn);
    return loadUser(id, conn);
  });
  ok(res, shape(updated), "Account updated.");
}));

// PATCH /api/accounts/:id/status: disable or enable
router.patch("/:id/status", idParam(), validate({ active: { type: "enum", required: true, values: [true, false], label: "active" } }),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const u = await loadManaged(id);
    const active = req.valid.active;
    await pool.query("UPDATE users SET is_active = ? WHERE id = ?", [active ? 1 : 0, id]);
    await logActivity({ userId: req.user.id, action: active ? "account_enabled" : "account_disabled", entityType: "user", entityId: id, details: { email: u.email } });
    ok(res, shape(await loadUser(id)), active ? "Account enabled." : "Account disabled. They can no longer log in.");
  }));

// POST /api/accounts/:id/reset-password: new temporary password (forgotten password)
router.post("/:id/reset-password", idParam(), wrap(async (req, res) => {
  const id = Number(req.params.id);
  const u = await loadManaged(id);
  const temporaryPassword = makeTemporaryPassword();
  await pool.query("UPDATE users SET password_hash = ?, must_change_password = 1, password_changed_at = NOW() WHERE id = ?", [await hashPassword(temporaryPassword), id]);
  await logActivity({ userId: req.user.id, action: "password_reset", entityType: "user", entityId: id, details: { email: u.email } });
  ok(res, { temporaryPassword }, "Password reset. Give the temporary password to the user; they must change it at first login.");
}));

export default router;
