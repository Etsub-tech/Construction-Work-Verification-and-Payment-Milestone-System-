
import { Router } from "express";
import { pool } from "../config/db.js";
import { authorize } from "../middleware/auth.js";

const router = Router();

// --------------------------------------------------
// HEAD ENGINEER DASHBOARD
// GET /api/dashboard/head
// --------------------------------------------------

router.get("/head", authorize("dashboard.head"), async (req, res, next) => {
  try {
    const [
      [projectRows],
      [milestoneRows],
      [paymentRows],
      [workerRows],
      [activityRows],
    ] = await Promise.all([
      // Project totals and status breakdown
      pool.query(`
        SELECT
          COUNT(*) AS totalProjects,
          COALESCE(SUM(contract_value), 0) AS totalContractValue,
          COALESCE(SUM(status = 'planned'), 0) AS plannedProjects,
          COALESCE(SUM(status = 'ongoing'), 0) AS ongoingProjects,
          COALESCE(SUM(status = 'completed'), 0) AS completedProjects,
          COALESCE(SUM(status = 'on_hold'), 0) AS onHoldProjects
        FROM projects
      `),

      // Milestone totals
      pool.query(`
        SELECT
          COUNT(*) AS totalMilestones,
          COALESCE(SUM(status = 'pending_review'), 0) AS pendingReview,
          COALESCE(SUM(status = 'approved'), 0) AS approved,
          COALESCE(SUM(status = 'rejected'), 0) AS rejected,
          COALESCE(SUM(status = 'in_progress'), 0) AS inProgress,
          COALESCE(SUM(status = 'not_started'), 0) AS notStarted
        FROM milestones
      `),

      // Payments already released
      pool.query(`
        SELECT
          COALESCE(SUM(amount), 0) AS totalReleased,
          COUNT(*) AS releaseCount
        FROM client_payments
      `),

      // Worker verification status
      pool.query(`
        SELECT
          COUNT(*) AS totalWorkers,
          COALESCE(SUM(verification_status = 'verified'), 0) AS verified,
          COALESCE(SUM(verification_status = 'pending'), 0) AS pending,
          COALESCE(SUM(verification_status = 'rejected'), 0) AS rejected
        FROM workers
      `),

      // Most recent activity
      pool.query(`
        SELECT
          a.id,
          a.action,
          a.entity_type AS entityType,
          a.entity_id AS entityId,
          a.details,
          a.created_at AS createdAt,
          u.name AS userName,
          u.role AS userRole
        FROM activity_log a
        LEFT JOIN users u ON u.id = a.user_id
        ORDER BY a.created_at DESC
        LIMIT 10
      `),
    ]);

    res.json({
      success: true,
      data: {
        projects: projectRows[0],
        milestones: milestoneRows[0],
        payments: paymentRows[0],
        workers: workerRows[0],
        recentActivity: activityRows,
      },
    });
  } catch (error) {
    next(error);
  }
});

// --------------------------------------------------
// SUPERVISOR DASHBOARD
// GET /api/dashboard/supervisor
// --------------------------------------------------

router.get(
  "/supervisor",
  authorize("dashboard.supervisor"),
  async (req, res, next) => {
    try {
      const supervisorId = req.user.id;

      // Only projects assigned to this supervisor
      const [projects] = await pool.query(
        `
          SELECT
            p.id,
            p.name,
            p.location,
            p.status,
            p.start_date AS startDate,
            p.planned_end_date AS plannedEndDate,
            p.contract_value AS contractValue,

            (
              SELECT COUNT(*)
              FROM project_workers pw
              WHERE pw.project_id = p.id
                AND pw.status = 'active'
            ) AS activeWorkers,

            (
              SELECT COUNT(*)
              FROM milestones m
              WHERE m.project_id = p.id
                AND m.status = 'pending_review'
            ) AS pendingMilestones,

            (
              SELECT COUNT(*)
              FROM milestones m
              WHERE m.project_id = p.id
                AND m.status = 'approved'
            ) AS approvedMilestones

          FROM projects p
          INNER JOIN project_supervisors ps
            ON ps.project_id = p.id
          WHERE ps.supervisor_id = ?
          ORDER BY p.created_at DESC
        `,
        [supervisorId]
      );

      // Overall milestone totals for assigned projects
      const [milestoneRows] = await pool.query(
        `
          SELECT
            COUNT(m.id) AS totalMilestones,
            COALESCE(SUM(m.status = 'pending_review'), 0) AS pendingReview,
            COALESCE(SUM(m.status = 'approved'), 0) AS approved,
            COALESCE(SUM(m.status = 'rejected'), 0) AS rejected,
            COALESCE(SUM(m.status = 'in_progress'), 0) AS inProgress,
            COALESCE(SUM(m.status = 'not_started'), 0) AS notStarted
          FROM project_supervisors ps
          INNER JOIN milestones m ON m.project_id = ps.project_id
          WHERE ps.supervisor_id = ?
        `,
        [supervisorId]
      );

      const totalActiveWorkers = projects.reduce(
        (total, project) => total + Number(project.activeWorkers),
        0
      );

      res.json({
        success: true,
        data: {
          summary: {
            assignedProjects: projects.length,
            activeWorkers: totalActiveWorkers,
            ...milestoneRows[0],
          },
          projects,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
