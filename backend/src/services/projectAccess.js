import { pool } from "../config/db.js";
import { forbidden } from "../utils/AppError.js";

// SQL condition (projects alias "p") limiting each role to its own projects.
export function ownProjects(user) {
  if (user.role === "head") return { sql: "1=1", args: [] };
  if (user.role === "supervisor")
    return { sql: "EXISTS (SELECT 1 FROM project_supervisors ps WHERE ps.project_id = p.id AND ps.supervisor_id = ?)", args: [user.id] };
  if (user.role === "consultant") return { sql: "p.consultant_id = ?", args: [user.id] };
  return { sql: "(p.client_id = ? OR p.id = ?)", args: [user.id, user.projectId] };
}

export async function assertOwnProject(user, projectId) {
  const own = ownProjects(user);
  const [rows] = await pool.query(`SELECT 1 FROM projects p WHERE p.id = ? AND ${own.sql}`, [projectId, ...own.args]);
  if (!rows.length) throw forbidden("You do not have access to this project.");
}

export async function listOwnProjects(user) {
  const own = ownProjects(user);
  const [rows] = await pool.query(`SELECT p.id, p.name FROM projects p WHERE ${own.sql} ORDER BY p.name`, own.args);
  return rows;
}
