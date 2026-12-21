import { pool } from "../config/db.js";

// SHARED CHECK "is this supervisor assigned to project X?" (PRJ-06, BR-13).
// MEMBER 2 OWNS THIS FILE. Member 1 only calls it to decide what a supervisor may see.
export async function isSupervisorAssigned(supervisorId, projectId, conn = pool) {
  const [rows] = await conn.query(
    "SELECT 1 FROM project_supervisors WHERE supervisor_id = ? AND project_id = ? LIMIT 1", [supervisorId, projectId]);
  return rows.length > 0;
}
