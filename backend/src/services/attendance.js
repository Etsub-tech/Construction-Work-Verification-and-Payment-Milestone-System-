// Attendance (ATT-01 to 06, BR-3, BR-12, NFR-19)
import { pool, withTransaction } from "../config/db.js";
import { badRequest } from "../utils/AppError.js";
import { logActivity } from "./activityLog.js";
import { assertOwnProject, ownProjects } from "./projectAccess.js";
import { recordsProblem } from "./attendanceRules.js";
import { todayLocal } from "./workerRules.js";

// Verified workers with an active assignment on this date, plus any status already saved.
const ELIGIBLE = `
  SELECT DISTINCT w.id AS workerId, w.full_name AS name, w.trade, a.status
    FROM project_workers pw
    JOIN workers w ON w.id = pw.worker_id AND w.verification_status = 'verified'
    LEFT JOIN attendance a ON a.project_id = pw.project_id AND a.worker_id = w.id AND a.work_date = ?
   WHERE pw.project_id = ? AND pw.status = 'active' AND pw.start_date <= ?
   ORDER BY w.full_name`;

export async function getSheet(user, projectId, date = todayLocal()) {
  await assertOwnProject(user, projectId);
  const [workers] = await pool.query(ELIGIBLE, [date, projectId, date]);
  return { date, today: todayLocal(), workers };
}

/** Bulk save for one day. All or nothing. */
export async function saveDay(user, { projectId, date, records, reason }) {
  await assertOwnProject(user, projectId);
  const problem = recordsProblem(records);
  if (problem) throw badRequest(problem);
  const today = todayLocal();
  if (date > today) throw badRequest("Attendance cannot be recorded for a future date.");

  return withTransaction(async (conn) => {
    const [eligible] = await conn.query(ELIGIBLE, [date, projectId, date]);
    const current = new Map(eligible.map((w) => [w.workerId, w.status]));
    if (records.some((r) => !current.has(r.workerId)))
      throw badRequest("Only verified workers actively assigned to this project can be recorded.");

    const changes = records.filter((r) => current.get(r.workerId) !== r.status);
    const past = date < today;
    if (past && changes.length && !reason) throw badRequest("Give a reason for changing a past day.");

    for (const { workerId, status } of changes) {
      const old = current.get(workerId);
      await conn.query(
        `INSERT INTO attendance (project_id, worker_id, work_date, status, recorded_by) VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status)`, [projectId, workerId, date, status, user.id]);
      if (old || past) {
        await conn.query(
          `INSERT INTO attendance_changes (attendance_id, old_status, new_status, reason, changed_by)
           SELECT id, ?, ?, ?, ? FROM attendance WHERE project_id = ? AND worker_id = ? AND work_date = ?`,
          [old, status, reason ?? null, user.id, projectId, workerId, date]);
      }
    }
    if (past && changes.length) {
      await logActivity({ userId: user.id, action: "attendance_changed", entityType: "project", entityId: projectId,
        details: { date, reason, workers: changes.map((c) => c.workerId) } }, conn);
    }
    return { saved: changes.length };
  });
}

function filters(user, { projectId, workerId, from, to }) {
  const own = ownProjects(user);
  const where = [own.sql], args = [...own.args];
  if (projectId) { where.push("a.project_id = ?"); args.push(projectId); }
  if (workerId) { where.push("a.worker_id = ?"); args.push(workerId); }
  if (from) { where.push("a.work_date >= ?"); args.push(from); }
  if (to) { where.push("a.work_date <= ?"); args.push(to); }
  return { sql: `FROM attendance a JOIN workers w ON w.id = a.worker_id JOIN projects p ON p.id = a.project_id
                 WHERE ${where.join(" AND ")}`, args };
}

/** ATT-05: by worker, project and date range (newest first, at most 2000 rows). */
export async function listAttendance(user, q) {
  const f = filters(user, q);
  const [rows] = await pool.query(
    `SELECT a.id, a.work_date AS date, a.status, w.id AS workerId, w.full_name AS name, p.name AS project
     ${f.sql} ORDER BY a.work_date DESC, w.full_name LIMIT 2000`, f.args);
  return rows;
}

/** ATT-06: days worked (present + late) per worker. A date worked on two projects counts once. */
export async function daysWorked(user, q) {
  const f = filters(user, q);
  const [rows] = await pool.query(
    `SELECT w.id AS workerId, w.full_name AS name,
            SUM(a.status = 'present') AS present, SUM(a.status = 'late') AS late, SUM(a.status = 'absent') AS absent,
            COUNT(DISTINCT IF(a.status <> 'absent', a.work_date, NULL)) AS daysWorked
     ${f.sql} GROUP BY w.id, w.full_name ORDER BY w.full_name`, f.args);
  return rows.map((r) => ({ ...r, present: Number(r.present), late: Number(r.late), absent: Number(r.absent), daysWorked: Number(r.daysWorked) }));
}

/** For Members 3 and 6: days one worker worked on one project in a period. Check permissions before calling. */
export async function countDaysWorked(workerId, projectId, from, to, conn = pool) {
  const [[r]] = await conn.query(
    `SELECT COUNT(*) AS n FROM attendance
      WHERE worker_id = ? AND project_id = ? AND work_date BETWEEN ? AND ? AND status <> 'absent'`,
    [workerId, projectId, from, to]);
  return Number(r.n);
}
