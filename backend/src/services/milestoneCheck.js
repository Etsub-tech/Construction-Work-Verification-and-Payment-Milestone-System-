import { pool } from "../config/db.js";

// SHARED CHECK "is this milestone approved?" (INT-01, BR-8).
// MEMBER 5 OWNS THIS FILE: replace the body if the approval rule becomes richer
// (for example reading the consultant decision table). Members 1 and 6 only call it.
export async function isMilestoneApproved(milestoneId, conn = pool) {
  const [rows] = await conn.query("SELECT status FROM milestones WHERE id = ?", [milestoneId]);
  return rows.length > 0 && rows[0].status === "approved";
}
