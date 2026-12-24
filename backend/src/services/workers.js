// Workers module (Member 3): registration, verification, assignment, search, profile.
// Every rule is enforced here on the server, not only in the React pages (NFR-06).
// Requirement IDs refer to SRS Revision 2, section 4.3 and section 5.
import { pool, withTransaction } from "../config/db.js";
import { AppError, badRequest, forbidden, notFound } from "../utils/AppError.js";
import { toIso } from "../utils/respond.js";
import { logActivity } from "./activityLog.js";
import { isSupervisorAssigned } from "./assignmentCheck.js";
import { STATUS_LABEL, initials, likeEscape, todayLocal, registrationRules, editRules } from "./workerRules.js";

const conflict = (message, extra) => new AppError(409, message, extra);

// ------------------------------------------------------------------ shapes (what the API returns)

// List row: the fields WorkerRow.jsx and mockData.workers use.
const listShape = (r) => ({
  id: r.id,
  initials: initials(r.full_name),
  name: r.full_name,
  trade: r.trade,
  nationalId: r.national_id,
  status: STATUS_LABEL[r.verification_status],
  workerType: r.worker_type,
  phone: r.phone,
});

const detailShape = (r) => ({
  ...listShape(r),
  gender: r.gender,
  dateOfBirth: r.date_of_birth,
  address: r.address,
  verification: {
    status: STATUS_LABEL[r.verification_status],
    by: r.verified_by ? { id: r.verified_by, name: r.verified_by_name ?? null } : null,
    at: toIso(r.verified_at),
    reason: r.rejection_reason,
  },
  registeredBy: { id: r.registered_by, name: r.registered_by_name ?? null },
  registeredAt: toIso(r.registered_at),
});

const assignmentShape = (r) => ({
  id: r.id,
  projectId: r.project_id,
  projectName: r.project_name ?? null,
  workerId: r.worker_id,
  workerName: r.full_name ?? undefined,
  siteRole: r.site_role,
  startDate: r.start_date,
  endDate: r.end_date,
  status: r.status,
});

// ------------------------------------------------------------------ helpers

async function loadWorker(id, conn = pool, { lock = false } = {}) {
  const [rows] = await conn.query(
    `SELECT w.*, r.name AS registered_by_name, v.name AS verified_by_name
       FROM workers w
       JOIN users r ON r.id = w.registered_by
       LEFT JOIN users v ON v.id = w.verified_by
      WHERE w.id = ? ${lock ? "FOR UPDATE OF w" : ""}`, [id]);
  if (!rows.length) throw notFound("Worker not found.");
  return rows[0];
}

async function duplicateIdError(nationalId, conn = pool) {
  const [rows] = await conn.query("SELECT id, full_name FROM workers WHERE national_id = ?", [nationalId]);
  const w = rows[0];
  return conflict(
    w ? `This national ID is already registered to ${w.full_name}.` : "This national ID is already registered.",
    w ? { existingWorker: { id: w.id, name: w.full_name } } : {},
  );
}

function throwIfErrors(errors) {
  const messages = Object.values(errors);
  if (messages.length) {
    throw badRequest(messages.length === 1 ? messages[0] : `Please fix ${messages.length} fields: ${messages.join(" ")}`, { errors });
  }
}

/**
 * Project access (PRJ-06, BR-13): the Head Engineer may view any project; only a supervisor
 * assigned to the project (Member 2's isSupervisorAssigned) may view or change its workers.
 */
async function assertProjectAccess(user, projectId, { write }, conn = pool) {
  const [rows] = await conn.query("SELECT id, name FROM projects WHERE id = ?", [projectId]);
  if (!rows.length) throw notFound("Project not found.");
  if (user.role === "head" && !write) return rows[0];
  if (user.role === "supervisor" && await isSupervisorAssigned(user.id, projectId, conn)) return rows[0];
  throw forbidden(write
    ? "Only the supervisor assigned to this project can change its workers."
    : "You can only see workers of your own projects.");
}

// ------------------------------------------------------------------ registration (WM-R)

/** WM-R1 to R5, BR-1, BR-2. v = req.valid from the route. */
export async function registerWorker(user, v) {
  const { value, errors } = registrationRules(v);
  throwIfErrors(errors);

  return withTransaction(async (conn) => {
    // WM-R2: refuse an existing national ID and show whose it is.
    const [dup] = await conn.query("SELECT id FROM workers WHERE national_id = ?", [value.national_id]);
    if (dup.length) throw await duplicateIdError(value.national_id, conn);

    const cols = Object.keys(value);
    let ins;
    try {
      // verification_status defaults to 'pending' (WM-R3, BR-2); registered_by/at set once (WM-R4).
      [ins] = await conn.query(
        `INSERT INTO workers (${cols.join(", ")}, registered_by) VALUES (${cols.map(() => "?").join(", ")}, ?)`,
        [...cols.map((c) => value[c]), user.id]);
    } catch (err) {
      if (err.code === "ER_DUP_ENTRY") throw await duplicateIdError(value.national_id, conn);
      throw err;
    }
    await logActivity({ userId: user.id, action: "worker_registered", entityType: "worker", entityId: ins.insertId,
      details: { name: value.full_name } }, conn);
    return detailShape(await loadWorker(ins.insertId, conn));
  });
}

/** WM-R6: supervisor edits phone, address, trade; only the Head Engineer edits national ID or name. */
export async function editWorker(user, id, v) {
  const { value, errors, forbiddenFields } = editRules(v, user.role);
  if (forbiddenFields.length) {
    const headOnly = forbiddenFields.some((f) => f === "name" || f === "nationalId");
    throw forbidden(headOnly ? "Only the Head Engineer can change a worker's national ID or full name."
                             : `You cannot change: ${forbiddenFields.join(", ")}.`);
  }
  throwIfErrors(errors);
  const cols = Object.keys(value);
  if (!cols.length) throw badRequest(user.role === "head" ? "Nothing to change. Send nationalId or name." : "Nothing to change. Send phone, address or trade.");

  return withTransaction(async (conn) => {
    await loadWorker(id, conn, { lock: true });
    if (value.national_id) {
      const [dup] = await conn.query("SELECT id FROM workers WHERE national_id = ? AND id <> ?", [value.national_id, id]);
      if (dup.length) throw await duplicateIdError(value.national_id, conn);
    }
    await conn.query(`UPDATE workers SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`, [...cols.map((c) => value[c]), id]);
    await logActivity({ userId: user.id, action: "worker_updated", entityType: "worker", entityId: id, details: { fields: Object.keys(v) } }, conn);
    return detailShape(await loadWorker(id, conn));
  });
}

/**
 * WM-R7, BR-6: a worker with assignments, attendance or payment allocations is never deleted.
 * Allowed for the Head Engineer or the supervisor who registered the worker.
 */
export async function deleteWorker(user, id) {
  return withTransaction(async (conn) => {
    const w = await loadWorker(id, conn, { lock: true });
    if (user.role !== "head" && w.registered_by !== user.id) {
      throw forbidden("Only the Head Engineer or the supervisor who registered this worker can delete it.");
    }

    const [[{ n }]] = await conn.query(
      "SELECT COUNT(*) AS n FROM project_workers WHERE worker_id = ?",
      [id]
    );

    // Payment allocations are checked directly so payment history is protected
    // even if assignment-related logic changes in another module.
    const [[{ allocationCount }]] = await conn.query(
      "SELECT COUNT(*) AS allocationCount FROM worker_milestone_allocations WHERE worker_id = ?",
      [id]
    );

    if (
      Number(n) > 0 ||
      Number(allocationCount) > 0 ||
      await attendanceCount(id, conn) > 0
    ) {
      throw conflict("This worker has assignments, attendance or payment history and can never be deleted.");
    }

    await conn.query("DELETE FROM workers WHERE id = ?", [id]);
    await logActivity({ userId: user.id, action: "worker_deleted", entityType: "worker", entityId: id,
      details: { name: w.full_name, nationalId: w.national_id } }, conn);
    return { id };
  });
}

// ------------------------------------------------------------------ verification (WM-V)

/** WM-V1: pending workers, oldest first. */
export async function listPending() {
  const [rows] = await pool.query(
    "SELECT * FROM workers WHERE verification_status = 'pending' ORDER BY registered_at, id");
  return rows.map(listShape);
}

/** WM-V2, WM-V3: pending -> verified or rejected, saving who and when. */
export async function verifyWorker(user, id, { approved, reason }) {
  const decision = approved ? "verified" : "rejected";
  return withTransaction(async (conn) => {
    const w = await loadWorker(id, conn, { lock: true });
    if (w.verification_status !== "pending") {
      throw conflict(`Only pending workers can be verified or rejected. This worker is ${STATUS_LABEL[w.verification_status]}.`);
    }
    await conn.query(
      "UPDATE workers SET verification_status = ?, verified_by = ?, verified_at = NOW(), rejection_reason = ? WHERE id = ?",
      [decision, user.id, approved ? null : (reason ?? null), id]);
    await logActivity({ userId: user.id, action: approved ? "worker_verified" : "worker_rejected", entityType: "worker", entityId: id,
      details: { name: w.full_name, reason: approved ? undefined : reason } }, conn);
    return detailShape(await loadWorker(id, conn));
  });
}

/** WM-V5: a corrected rejected worker goes back to pending. */
export async function resubmitWorker(user, id) {
  return withTransaction(async (conn) => {
    const w = await loadWorker(id, conn, { lock: true });
    if (w.verification_status !== "rejected") {
      throw conflict(`Only rejected workers can be sent back for checking. This worker is ${STATUS_LABEL[w.verification_status]}.`);
    }
    await conn.query(
      "UPDATE workers SET verification_status = 'pending', verified_by = NULL, verified_at = NULL, rejection_reason = NULL WHERE id = ?", [id]);
    await logActivity({ userId: user.id, action: "worker_resubmitted", entityType: "worker", entityId: id }, conn);
    return detailShape(await loadWorker(id, conn));
  });
}

/**
 * WM-V6, BR-4: the Head Engineer can withdraw a verification (verified -> rejected), but not
 * while the worker has an active assignment. The worker row is locked, so an assignment cannot
 * be created at the same moment.
 */
export async function revokeVerification(user, id, { reason }) {
  return withTransaction(async (conn) => {
    const w = await loadWorker(id, conn, { lock: true });
    if (w.verification_status !== "verified") {
      throw conflict(`Only verified workers can lose verification. This worker is ${STATUS_LABEL[w.verification_status]}.`);
    }
    const [[{ n }]] = await conn.query("SELECT COUNT(*) AS n FROM project_workers WHERE worker_id = ? AND status = 'active'", [id]);
    if (Number(n) > 0) throw conflict("This worker has active assignments. End them before changing the verification.");
    await conn.query(
      "UPDATE workers SET verification_status = 'rejected', verified_by = ?, verified_at = NOW(), rejection_reason = ? WHERE id = ?",
      [user.id, reason, id]);
    await logActivity({ userId: user.id, action: "worker_verification_revoked", entityType: "worker", entityId: id, details: { reason } }, conn);
    return detailShape(await loadWorker(id, conn));
  });
}

// ------------------------------------------------------------------ assignment (WM-A)

/**
 * WM-A1 to A3, BR-3, PRJ-08: only the project's supervisor, only verified workers,
 * never the same worker + project + start date twice. Warns (does not block) when the
 * worker is already active on another project.
 */
export async function assignWorker(user, projectId, { workerId, siteRole, startDate }) {
  const start = startDate ?? todayLocal();
  const assignmentId = await withTransaction(async (conn) => {
    await assertProjectAccess(user, projectId, { write: true }, conn);
    const w = await loadWorker(workerId, conn, { lock: true });
    if (w.verification_status !== "verified") {
      throw conflict(`Only verified workers can be assigned. This worker is ${STATUS_LABEL[w.verification_status]}.`);
    }
    let ins;
    try {
      [ins] = await conn.query(
        "INSERT INTO project_workers (project_id, worker_id, site_role, start_date, assigned_by) VALUES (?, ?, ?, ?, ?)",
        [projectId, workerId, siteRole, start, user.id]);
    } catch (err) {
      if (err.code === "ER_DUP_ENTRY") throw conflict("This worker is already assigned to this project with the same start date.");
      throw err;
    }
    await logActivity({ userId: user.id, action: "worker_assigned", entityType: "project_worker", entityId: ins.insertId,
      details: { workerId, projectId, siteRole } }, conn);
    return ins.insertId;
  });

  const [others] = await pool.query(
    `SELECT p.id, p.name FROM project_workers pw JOIN projects p ON p.id = pw.project_id
      WHERE pw.worker_id = ? AND pw.status = 'active' AND pw.project_id <> ?`, [workerId, projectId]);
  const [rows] = await pool.query("SELECT pw.*, p.name AS project_name FROM project_workers pw JOIN projects p ON p.id = pw.project_id WHERE pw.id = ?", [assignmentId]);
  return {
    assignment: assignmentShape(rows[0]),
    warning: others.length ? `This worker is also active on: ${others.map((o) => o.name).join(", ")}.` : null,
  };
}

/** WM-A6, WM-A7: end with a date not before the start; the row stays as history. */
export async function endAssignment(user, assignmentId, { endDate, outcome }) {
  const end = endDate ?? todayLocal();
  return withTransaction(async (conn) => {
    const [rows] = await conn.query("SELECT * FROM project_workers WHERE id = ? FOR UPDATE", [assignmentId]);
    if (!rows.length) throw notFound("Assignment not found.");
    const a = rows[0];
    await assertProjectAccess(user, a.project_id, { write: true }, conn);
    if (a.status !== "active") throw conflict(`This assignment has already ended (${a.status}).`);
    if (end < a.start_date) throw badRequest(`End date cannot be before the start date (${a.start_date}).`, { errors: { endDate: "Before the start date." } });
    await conn.query(
      "UPDATE project_workers SET status = ?, end_date = ?, ended_by = ?, ended_at = NOW() WHERE id = ?",
      [outcome ?? "completed", end, user.id, assignmentId]);
    await logActivity({ userId: user.id, action: "worker_assignment_ended", entityType: "project_worker", entityId: assignmentId,
      details: { outcome: outcome ?? "completed", endDate: end } }, conn);
    const [updated] = await conn.query("SELECT pw.*, p.name AS project_name FROM project_workers pw JOIN projects p ON p.id = pw.project_id WHERE pw.id = ?", [assignmentId]);
    return assignmentShape(updated[0]);
  });
}

/** WM-A4: workers of a project. status = active | ended | all */
export async function listProjectWorkers(user, projectId, status = "active") {
  await assertProjectAccess(user, projectId, { write: false });
  const filter = { active: "AND pw.status = 'active'", ended: "AND pw.status IN ('completed','removed')", all: "" }[status];
  const [rows] = await pool.query(
      `SELECT pw.*, w.full_name, w.trade, w.verification_status, p.name AS project_name
       FROM project_workers pw JOIN workers w ON w.id = pw.worker_id JOIN projects p ON p.id = pw.project_id
      WHERE pw.project_id = ? ${filter}
      ORDER BY w.full_name, pw.start_date`, [projectId]);
  return rows.map((r) => ({ ...assignmentShape(r), initials: initials(r.full_name), trade: r.trade, verification: STATUS_LABEL[r.verification_status] }));
}

/** WM-A5: every project a worker is or was on. */
export async function listWorkerAssignments(workerId) {
  await loadWorker(workerId);
  const [rows] = await pool.query(
    `SELECT pw.*, p.name AS project_name FROM project_workers pw JOIN projects p ON p.id = pw.project_id
      WHERE pw.worker_id = ? ORDER BY pw.start_date DESC, pw.id DESC`, [workerId]);
  return rows.map(assignmentShape);
}

// ------------------------------------------------------------------ search and profile (WM-S)

/** WM-S1: filter by name, national ID, trade and status; paged (3 s for 1,000 workers). */
export async function searchWorkers({ q, nationalId, trade, status, page = 1, limit = 100 }) {
  const where = [], args = [];
  if (q) { where.push("full_name LIKE ?"); args.push(`%${likeEscape(q)}%`); }
  if (nationalId) { where.push("national_id LIKE ?"); args.push(`${likeEscape(nationalId.toUpperCase())}%`); }
  if (trade) { where.push("trade = ?"); args.push(trade); }
  if (status) { where.push("verification_status = ?"); args.push(status); }
  const [rows] = await pool.query(
    `SELECT * FROM workers ${where.length ? "WHERE " + where.join(" AND ") : ""}
      ORDER BY full_name, id LIMIT ? OFFSET ?`, [...args, limit, (page - 1) * limit]);
  return rows.map(listShape);
}

/** WM-S2, WM-V4: details, verification, assignments, attendance summary and payment amounts. */
export async function getProfile(id) {
  const w = await loadWorker(id);

  const [assignments, attendance, paymentResult] = await Promise.all([
    listWorkerAssignments(id),
    attendanceSummary(id),
    pool.query(
      `SELECT
         COALESCE(SUM(a.allocated_amount), 0) AS agreed,
         COALESCE((
           SELECT SUM(wp.amount)
           FROM worker_payments wp
           JOIN worker_payment_requests r
             ON r.id = wp.request_id
           JOIN worker_milestone_allocations wa
             ON wa.id = r.allocation_id
           WHERE wa.worker_id = ?
             AND r.status = 'approved'
         ), 0) AS paid
       FROM worker_milestone_allocations a
       WHERE a.worker_id = ?`,
      [id, id]
    ),
  ]);

  // mysql2 returns [rows, fields] from pool.query().
  const paymentTotals = paymentResult[0][0];

  // Work in cents to avoid floating-point subtraction errors.
  const toCents = (value) => {
    const [whole, fraction = ""] = String(value ?? "0").split(".");
    return Number(whole) * 100 + Number(fraction.padEnd(2, "0").slice(0, 2));
  };

  const agreedCents = toCents(paymentTotals.agreed);
  const paidCents = toCents(paymentTotals.paid);

  return {
    ...detailShape(w),
    assignments,
    attendance,
    payments: {
      agreed: agreedCents / 100,
      paid: paidCents / 100,
      outstanding: (agreedCents - paidCents) / 100,
    },
  };
}

// ------------------------------------------------------------------ attendance (Member 4's table, read only)

async function attendanceCount(workerId, conn = pool) {
  try {
    const [[{ n }]] = await conn.query("SELECT COUNT(*) AS n FROM attendance WHERE worker_id = ?", [workerId]);
    return Number(n);
  } catch (err) {
    if (err.code === "ER_NO_SUCH_TABLE") return 0;
    throw err;
  }
}

async function attendanceSummary(workerId) {
  try {
    const [rows] = await pool.query("SELECT status, COUNT(*) AS days FROM attendance WHERE worker_id = ? GROUP BY status", [workerId]);
    const s = { present: 0, late: 0, absent: 0 };
    for (const r of rows) s[r.status] = Number(r.days);
    return { ...s, daysWorked: s.present + s.late };
  } catch (err) {
    if (err.code === "ER_NO_SUCH_TABLE" || err.code === "ER_BAD_FIELD_ERROR") return null;
    throw err;
  }
}

// ------------------------------------------------------------------ shared helpers for other members

/**
 * For Member 4 (attendance, ATT-02, BR-3): is this worker verified AND actively assigned to the project?
 *   import { isWorkerActiveOnProject } from "./workers.js";
 */
export async function isWorkerActiveOnProject(workerId, projectId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT 1 FROM project_workers pw JOIN workers w ON w.id = pw.worker_id
      WHERE pw.worker_id = ? AND pw.project_id = ? AND pw.status = 'active' AND w.verification_status = 'verified' LIMIT 1`,
    [workerId, projectId]);
  return rows.length > 0;
}

/** For Member 4's attendance page: verified, actively assigned workers of a project. */
export async function listActiveWorkers(projectId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT w.id, w.full_name, w.trade FROM project_workers pw JOIN workers w ON w.id = pw.worker_id
      WHERE pw.project_id = ? AND pw.status = 'active' AND w.verification_status = 'verified'
      ORDER BY w.full_name`, [projectId]);
  return rows.map((r) => ({ id: r.id, initials: initials(r.full_name), name: r.full_name, trade: r.trade }));
}