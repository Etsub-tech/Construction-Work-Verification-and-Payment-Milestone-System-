import { Router } from "express";
import { pool } from "../config/db.js";
import { authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ok, wrap, toIso } from "../utils/respond.js";

const router = Router();

// GET /api/activity?userId=&action=&from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&limit=50  (Head Engineer, RPT-05)
router.get("/activity", authorize("activity.view"), validate({
  userId: { type: "int", min: 1, label: "userId" },
  action: { type: "string", max: 60, label: "action" },
  from: { type: "date", label: "from" },
  to: { type: "date", label: "to" },
  page: { type: "int", min: 1, label: "page" },
  limit: { type: "int", min: 1, max: 200, label: "limit" },
}, "query"), wrap(async (req, res) => {
  const { userId, action, from, to, page = 1, limit = 50 } = req.valid;
  const where = [], args = [];
  if (userId) { where.push("l.user_id = ?"); args.push(userId); }
  if (action) { where.push("l.action = ?"); args.push(action); }
  if (from) { where.push("l.created_at >= ?"); args.push(`${from} 00:00:00`); }
  if (to) { where.push("l.created_at < DATE_ADD(?, INTERVAL 1 DAY)"); args.push(to); }   // "to" day is included
  const w = where.length ? "WHERE " + where.join(" AND ") : "";

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM activity_log l ${w}`, args);
  const [rows] = await pool.query(
    `SELECT l.id, l.user_id, u.name AS user_name, u.role AS user_role, l.action, l.entity_type, l.entity_id, l.details, l.created_at
       FROM activity_log l LEFT JOIN users u ON u.id = l.user_id ${w}
      ORDER BY l.created_at DESC, l.id DESC LIMIT ? OFFSET ?`, [...args, limit, (page - 1) * limit]);

  ok(res, {
    items: rows.map((r) => ({
      id: r.id, userId: r.user_id, userName: r.user_name, userRole: r.user_role, action: r.action,
      entityType: r.entity_type, entityId: r.entity_id,
      details: typeof r.details === "string" ? JSON.parse(r.details) : r.details, at: toIso(r.created_at),
    })),
    page, limit, total, pages: Math.max(1, Math.ceil(total / limit)),
  });
}));

// GET /api/activity/actions: the distinct action names, to fill the filter drop-down
router.get("/activity/actions", authorize("activity.view"), wrap(async (_req, res) => {
  const [rows] = await pool.query("SELECT DISTINCT action FROM activity_log ORDER BY action");
  ok(res, rows.map((r) => r.action));
}));

export default router;
