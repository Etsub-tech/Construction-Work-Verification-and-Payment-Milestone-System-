import { pool } from "../config/db.js";

// SHARED CHECK "is this milestone approved?" (INT-01, BR-8).
// MEMBER 5 OWNS THIS FILE. Members 1 and 6 import and call isMilestoneApproved(milestoneId, conn?).
//
// Rules:
// - Pending, rejected, in_progress, and not_started milestones are NEVER payable (returns false).
// - An approved milestone is payable ONLY if:
//   1. It exists and milestones.status === 'approved'.
//   2. If any milestone_inspections rows exist for it, the latest inspection decision MUST be 'approved'.
//      (If no inspection rows exist—such as direct seed rows in Member 1's integration tests—
//       falls back to milestones.status === 'approved' for backward compatibility.)
export async function isMilestoneApproved(milestoneId, conn = pool) {
  const id = Number(milestoneId);
  if (!Number.isInteger(id) || id < 1) return false;

  const [rows] = await conn.query(
    `SELECT m.status,
            (SELECT mi.decision
               FROM milestone_inspections mi
              WHERE mi.milestone_id = m.id
              ORDER BY mi.id DESC
              LIMIT 1) AS latest_decision
       FROM milestones m
      WHERE m.id = ?
      LIMIT 1`,
    [id]
  );

  if (!rows.length) return false;
  const row = rows[0];
  if (row.status !== "approved") return false;
  if (row.latest_decision !== null && row.latest_decision !== undefined) {
    return row.latest_decision === "approved";
  }
  return true;
}

/**
 * Helper for Members 1 and 6: return approval state and payable amount source from the database.
 */
export async function getMilestonePaymentEligibility(milestoneId, conn = pool) {
  const id = Number(milestoneId);
  if (!Number.isInteger(id) || id < 1) {
    return { exists: false, approved: false, payable: false, status: null, agreedAmount: 0 };
  }

  const [rows] = await conn.query(
    `SELECT m.id, m.project_id, m.name, m.status, m.agreed_amount,
            (SELECT mi.decision
               FROM milestone_inspections mi
              WHERE mi.milestone_id = m.id
              ORDER BY mi.id DESC
              LIMIT 1) AS latest_decision
       FROM milestones m
      WHERE m.id = ?
      LIMIT 1`,
    [id]
  );

  if (!rows.length) {
    return { exists: false, approved: false, payable: false, status: null, agreedAmount: 0 };
  }

  const m = rows[0];
  const approved =
    m.status === "approved" &&
    (m.latest_decision === null || m.latest_decision === undefined || m.latest_decision === "approved");

  return {
    exists: true,
    milestoneId: m.id,
    projectId: m.project_id,
    name: m.name,
    status: m.status,
    approved,
    payable: approved,
    agreedAmount: Number(m.agreed_amount),
  };
}
