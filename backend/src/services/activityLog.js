import { pool } from "../config/db.js";

// SHARED FUNCTION: every module calls this to record approvals, rejections, releases and payments.
//
//   await logActivity({ userId: req.user.id, action: "milestone_approved", entityType: "milestone", entityId: 7,
//                       details: { project: 2 } });
//
// Pass `conn` (a transaction connection) to make the log row part of the same transaction as the change.
// Suggested action names: payment_released, worker_payment_requested, worker_payment_approved,
// worker_payment_rejected, worker_payment_paid, milestone_approved, milestone_rejected, worker_verified,
// worker_rejected, account_created, account_updated, account_disabled, account_enabled, password_reset
export async function logActivity({ userId, action, entityType = null, entityId = null, details = null }, conn = pool) {
  if (!action) throw new Error("logActivity: action is required");
  await conn.query(
    "INSERT INTO activity_log (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)",
    [userId ?? null, action, entityType, entityId, details ? JSON.stringify(details) : null]
  );
}
