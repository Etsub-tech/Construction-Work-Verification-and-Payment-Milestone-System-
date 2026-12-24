
import { Router } from "express";
import { pool, withTransaction } from "../config/db.js";
import { authorize } from "../middleware/auth.js";
import { idParam } from "../middleware/validate.js";
import { badRequest, notFound } from "../utils/AppError.js";
import { ok, created, wrap } from "../utils/respond.js";
import { logActivity } from "../services/activityLog.js";

const router = Router();

// GET /api/projects/:id/supervisors
router.get(
  "/:id/supervisors",
  authorize("projects.view"),
  idParam(),
  wrap(async (req, res) => {
    const projectId = Number(req.params.id);

    const [projects] = await pool.query(
      "SELECT id FROM projects WHERE id = ?",
      [projectId]
    );

    if (!projects.length) throw notFound("Project not found.");

    // Only the Head Engineer can view the full assignment list.
    if (req.user.role !== "head") {
      const [assigned] = await pool.query(
        `SELECT 1 FROM project_supervisors
         WHERE project_id = ? AND supervisor_id = ?`,
        [projectId, req.user.id]
      );

      if (!assigned.length) {
        throw notFound("Project not found or you do not have access.");
      }
    }

    const [supervisors] = await pool.query(
      `SELECT u.id, u.name, u.email, u.is_active, ps.assigned_at
       FROM project_supervisors ps
       JOIN users u ON u.id = ps.supervisor_id
       WHERE ps.project_id = ?
       ORDER BY u.name`,
      [projectId]
    );

    ok(res, supervisors);
  })
);

// POST /api/projects/:id/supervisors
router.post(
  "/:id/supervisors",
  authorize("projects.assign_supervisors"),
  idParam(),
  wrap(async (req, res) => {
    const projectId = Number(req.params.id);
    const supervisorId = Number(req.body.supervisorId);

    if (
      !Number.isInteger(supervisorId) ||
      supervisorId <= 0
    ) {
      throw badRequest("A valid supervisorId is required.");
    }

    const result = await withTransaction(async (conn) => {
      const [projects] = await conn.query(
        "SELECT id FROM projects WHERE id = ? FOR UPDATE",
        [projectId]
      );

      if (!projects.length) throw notFound("Project not found.");

      const [users] = await conn.query(
        `SELECT id, name, role, is_active
         FROM users WHERE id = ? FOR UPDATE`,
        [supervisorId]
      );

      const supervisor = users[0];

      if (!supervisor || supervisor.role !== "supervisor") {
        throw badRequest("The selected user is not a supervisor.");
      }

      if (!supervisor.is_active) {
        throw badRequest("Cannot assign an inactive supervisor.");
      }

      const [existing] = await conn.query(
        `SELECT 1 FROM project_supervisors
         WHERE project_id = ? AND supervisor_id = ?`,
        [projectId, supervisorId]
      );

      if (existing.length) {
        throw badRequest("This supervisor is already assigned.");
      }

      await conn.query(
        `INSERT INTO project_supervisors
         (project_id, supervisor_id)
         VALUES (?, ?)`,
        [projectId, supervisorId]
      );

      await logActivity({
        userId: req.user.id,
        action: "supervisor_assigned",
        entityType: "project",
        entityId: projectId,
        details: {
          supervisorId,
          supervisorName: supervisor.name,
        },
      }, conn);

      return {
        projectId,
        supervisorId,
        supervisorName: supervisor.name,
      };
    });

    created(res, result, "Supervisor assigned successfully.");
  })
);

// DELETE /api/projects/:id/supervisors/:supervisorId
router.delete(
  "/:id/supervisors/:supervisorId",
  authorize("projects.assign_supervisors"),
  wrap(async (req, res) => {
    const projectId = Number(req.params.id);
    const supervisorId = Number(req.params.supervisorId);

    if (
      !Number.isInteger(projectId) || projectId <= 0 ||
      !Number.isInteger(supervisorId) || supervisorId <= 0
    ) {
      throw badRequest("Invalid project or supervisor ID.");
    }

    await withTransaction(async (conn) => {
      const [projects] = await conn.query(
        "SELECT id FROM projects WHERE id = ?",
        [projectId]
      );

      if (!projects.length) throw notFound("Project not found.");

      const [result] = await conn.query(
        `DELETE FROM project_supervisors
         WHERE project_id = ? AND supervisor_id = ?`,
        [projectId, supervisorId]
      );

      if (!result.affectedRows) {
        throw notFound("Supervisor assignment not found.");
      }

      await logActivity({
        userId: req.user.id,
        action: "supervisor_removed",
        entityType: "project",
        entityId: projectId,
        details: { supervisorId },
      }, conn);
    });

    ok(res, {
      projectId,
      supervisorId,
    }, "Supervisor removed successfully.");
  })
);

export default router;
