import { pool, withTransaction } from "../config/db.js";
import { isMilestoneApproved } from "./milestoneCheck.js";
import { isSupervisorAssigned } from "./assignmentCheck.js";
import { logActivity } from "./activityLog.js";
import { toCents, fromCents } from "../utils/money.js";
import { forbidden, notFound, conflict, unprocessable } from "../utils/AppError.js";

// not released / partly released / fully released
export function releaseStatus(releasedCents, agreedCents) {
  if (releasedCents <= 0) return "not_released";
  return releasedCents >= agreedCents ? "fully_released" : "partly_released";
}

// Can this user look at this project's releases? head: all, client: own project, supervisor: assigned only.
export async function assertProjectAccess(user, projectId) {
  if (user.role === "head") return;
  if (user.role === "client" && user.projectId === projectId) return;
  if (user.role === "supervisor" && (await isSupervisorAssigned(user.id, projectId))) return;
  throw forbidden("You do not have access to this project.");
}

// Every milestone of a project with its release status.
// `full` adds amounts. Supervisors only get the status (they do not see the client's money details).
export async function listMilestoneReleases(projectId, full) {
  const [rows] = await pool.query(
    `SELECT m.id, m.name, m.status, m.agreed_amount, COALESCE(SUM(cp.amount), 0) AS released
       FROM milestones m LEFT JOIN client_payments cp ON cp.milestone_id = m.id
      WHERE m.project_id = ? GROUP BY m.id ORDER BY m.id`, [projectId]);
  return rows.map((r) => {
    const agreed = toCents(r.agreed_amount), released = toCents(r.released);
    const item = { milestoneId: r.id, name: r.name, milestoneStatus: r.status, releaseStatus: releaseStatus(released, agreed) };
    if (full) Object.assign(item, { agreedAmount: fromCents(agreed), releasedAmount: fromCents(released), remainingAmount: fromCents(agreed - released) });
    return item;
  });
}

// Milestones of ALL projects the user may see, with release status.
// head: every project (full amounts); supervisor: only assigned projects (status only).
export async function listAllMilestoneReleases(user) {
  const full = user.role === "head";
  const join = full ? "" : "JOIN project_supervisors ps ON ps.project_id = p.id AND ps.supervisor_id = ?";
  const [rows] = await pool.query(
    `SELECT p.id AS project_id, p.name AS project_name, m.id, m.name, m.status, m.agreed_amount,
            COALESCE(SUM(cp.amount), 0) AS released
       FROM milestones m JOIN projects p ON p.id = m.project_id ${join}
       LEFT JOIN client_payments cp ON cp.milestone_id = m.id
      GROUP BY m.id, p.id ORDER BY p.name, m.id`, full ? [] : [user.id]);
  return rows.map((r) => {
    const agreed = toCents(r.agreed_amount), released = toCents(r.released);
    const item = { projectId: r.project_id, projectName: r.project_name, milestoneId: r.id, name: r.name,
                   milestoneStatus: r.status, releaseStatus: releaseStatus(released, agreed) };
    if (full) Object.assign(item, { agreedAmount: fromCents(agreed), releasedAmount: fromCents(released), remainingAmount: fromCents(agreed - released) });
    return item;
  });
}

export async function listReleases(projectId) {
  const [rows] = await pool.query(
    `SELECT cp.id, cp.milestone_id, m.name AS milestone, cp.amount, cp.payment_date, cp.reference,
            u.name AS released_by, cp.released_at
       FROM client_payments cp JOIN milestones m ON m.id = cp.milestone_id JOIN users u ON u.id = cp.released_by
      WHERE cp.project_id = ? ORDER BY cp.released_at DESC, cp.id DESC`, [projectId]);
  return rows;
}

// Client records a release for an approved milestone of THEIR project (CPR-01..05, BR-11).
export async function recordRelease(user, { milestoneId, amount, date, reference }) {
  return withTransaction(async (conn) => {
    // Lock the milestone row so two releases at the same moment cannot together go over the agreed amount.
    const [ms] = await conn.query("SELECT id, project_id, name, agreed_amount FROM milestones WHERE id = ? FOR UPDATE", [milestoneId]);
    const m = ms[0];
    if (!m) throw notFound("Milestone not found.");
    if (m.project_id !== user.projectId) throw forbidden("This milestone is not part of your project.");

    if (!(await isMilestoneApproved(milestoneId, conn))) {
      throw conflict("This milestone is not approved yet, so no payment can be released for it.");
    }

    const [sum] = await conn.query("SELECT COALESCE(SUM(amount), 0) AS total FROM client_payments WHERE milestone_id = ?", [milestoneId]);
    const agreed = toCents(m.agreed_amount), already = toCents(sum[0].total), now = toCents(amount);
    if (already + now > agreed) {
      throw unprocessable(
        `This would release more than the agreed amount. Agreed: ${fromCents(agreed).toFixed(2)}, already released: ${fromCents(already).toFixed(2)}, remaining: ${fromCents(agreed - already).toFixed(2)}.`,
        { remainingAmount: fromCents(agreed - already) });
    }

    const [ins] = await conn.query(
      "INSERT INTO client_payments (project_id, milestone_id, amount, payment_date, reference, released_by) VALUES (?, ?, ?, ?, ?, ?)",
      [m.project_id, milestoneId, amount, date, reference, user.id]);
    await logActivity({
      userId: user.id, action: "payment_released", entityType: "client_payment", entityId: ins.insertId,
      details: { milestoneId, milestone: m.name, amount: fromCents(now), reference, date },
    }, conn);

    const total = already + now;
    return { id: ins.insertId, milestoneId, amount: fromCents(now), releaseStatus: releaseStatus(total, agreed),
             releasedAmount: fromCents(total), remainingAmount: fromCents(agreed - total) };
  });
}