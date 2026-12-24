// In-app notifications service for Member 5 (notification bell + duplicate prevention via dedupe_key).
import { pool } from "../config/db.js";
import { notFound } from "../utils/AppError.js";
import { toIso } from "../utils/respond.js";

const shape = (row) => ({
  id: row.id,
  projectId: row.project_id,
  projectName: row.project_name ?? null,
  milestoneId: row.milestone_id,
  milestoneName: row.milestone_name ?? null,
  submissionId: row.submission_id,
  type: row.type,
  title: row.title,
  message: row.message,
  isRead: Boolean(row.is_read),
  readAt: toIso(row.read_at),
  createdAt: toIso(row.created_at),
});

/**
 * Create a single notification safely (ignores duplicate user_id + dedupe_key).
 */
export async function createNotification(
  {
    userId,
    projectId = null,
    milestoneId = null,
    submissionId = null,
    type,
    title,
    message,
    dedupeKey = null,
  },
  conn = pool
) {
  if (!userId || !type || !title || !message) {
    throw new Error("createNotification: userId, type, title, and message are required");
  }
  const [result] = await conn.query(
    `INSERT IGNORE INTO notifications
       (user_id, project_id, milestone_id, submission_id, type, title, message, dedupe_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, projectId, milestoneId, submissionId, type, title, message, dedupeKey]
  );
  return { inserted: result.affectedRows > 0, id: result.insertId || null };
}

/**
 * Notify multiple unique active users (e.g., Head Engineers + assigned Consultant).
 */
export async function notifyUsers(userIds, payload, conn = pool) {
  const uniqueIds = [...new Set(userIds.filter((id) => Number.isInteger(Number(id)) && Number(id) > 0).map(Number))];
  const results = [];
  for (const userId of uniqueIds) {
    const dedupeKey = payload.dedupeKey ? `${payload.dedupeKey}:u${userId}` : null;
    const res = await createNotification({ ...payload, userId, dedupeKey }, conn);
    results.push({ userId, ...res });
  }
  return results;
}

/** Get all active Head Engineer user IDs. */
export async function getActiveHeadUserIds(conn = pool) {
  const [rows] = await conn.query("SELECT id FROM users WHERE role = 'head' AND is_active = 1");
  return rows.map((r) => r.id);
}

/** List notifications for the logged-in user (newest first). */
export async function listNotifications(userId, { unreadOnly = false, limit = 30, page = 1 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const offset = (safePage - 1) * safeLimit;

  const where = ["n.user_id = ?"];
  const args = [userId];
  if (unreadOnly) {
    where.push("n.is_read = 0");
  }
  const whereSql = where.join(" AND ");

  const [rows] = await pool.query(
    `SELECT n.*, p.name AS project_name, m.name AS milestone_name
       FROM notifications n
       LEFT JOIN projects p ON p.id = n.project_id
       LEFT JOIN milestones m ON m.id = n.milestone_id
      WHERE ${whereSql}
      ORDER BY n.created_at DESC, n.id DESC
      LIMIT ? OFFSET ?`,
    [...args, safeLimit, offset]
  );

  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total FROM notifications n WHERE ${whereSql}`,
    args
  );
  const [[{ unreadCount }]] = await pool.query(
    "SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND is_read = 0",
    [userId]
  );

  return {
    items: rows.map(shape),
    total: Number(total),
    unreadCount: Number(unreadCount),
    page: safePage,
    limit: safeLimit,
  };
}

/** Get only the unread count for the notification bell badge. */
export async function getUnreadCount(userId) {
  const [[{ unreadCount }]] = await pool.query(
    "SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND is_read = 0",
    [userId]
  );
  return { unreadCount: Number(unreadCount) };
}

/** Mark one notification belonging to the current user as read. */
export async function markNotificationRead(userId, notificationId) {
  const [rows] = await pool.query(
    "SELECT id, is_read, read_at FROM notifications WHERE id = ? AND user_id = ?",
    [notificationId, userId]
  );
  if (!rows.length) {
    throw notFound("Notification not found.");
  }
  if (!rows[0].is_read) {
    await pool.query(
      "UPDATE notifications SET is_read = 1, read_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?",
      [notificationId, userId]
    );
  }
  const [[updated]] = await pool.query(
    `SELECT n.*, p.name AS project_name, m.name AS milestone_name
       FROM notifications n
       LEFT JOIN projects p ON p.id = n.project_id
       LEFT JOIN milestones m ON m.id = n.milestone_id
      WHERE n.id = ?`,
    [notificationId]
  );
  return shape(updated);
}

/** Mark all unread notifications for the current user as read. */
export async function markAllNotificationsRead(userId) {
  const [result] = await pool.query(
    "UPDATE notifications SET is_read = 1, read_at = CURRENT_TIMESTAMP WHERE user_id = ? AND is_read = 0",
    [userId]
  );
  return { updated: result.affectedRows };
}
