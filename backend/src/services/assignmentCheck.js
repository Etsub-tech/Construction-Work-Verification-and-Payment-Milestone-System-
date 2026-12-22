
import { pool } from "../config/db.js";

// Shared check: determine whether a supervisor is assigned to a project.
// Used by Member 1, Member 2, Member 3, and other modules.

export async function isSupervisorAssignedToProject(
  supervisorId,
  projectId,
  conn = pool
) {
  const [rows] = await conn.query(
    `SELECT 1
     FROM project_supervisors
     WHERE supervisor_id = ? AND project_id = ?
     LIMIT 1`,
    [supervisorId, projectId]
  );

  return rows.length > 0;
}

// Backward compatibility.
// Member 3's existing code imports isSupervisorAssigned.
export const isSupervisorAssigned = isSupervisorAssignedToProject;
