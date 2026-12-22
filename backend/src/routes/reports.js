
import { Router } from "express";
import { pool, withTransaction } from "../config/db.js";
import { authorize } from "../middleware/auth.js";
import { validate, idParam } from "../middleware/validate.js";
import { badRequest, forbidden, notFound, conflict } from "../utils/AppError.js";
import { ok, created, wrap } from "../utils/respond.js";
import { logActivity } from "../services/activityLog.js";

const router = Router();

const reportShape = (row) => ({
  id: row.id,
  projectId: row.project_id,
  projectName: row.project_name ?? null,
  title: row.title,
  content: row.content,
  reportDate: row.report_date,
  createdBy: row.created_by,
  createdByName: row.created_by_name ?? null,
  updatedBy: row.updated_by,
  updatedByName: row.updated_by_name ?? null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const REPORT_SELECT = `
  SELECT r.*,
         p.name AS project_name,
         creator.name AS created_by_name,
         editor.name AS updated_by_name
  FROM reports r
  JOIN projects p ON p.id = r.project_id
  JOIN users creator ON creator.id = r.created_by
  JOIN users editor ON editor.id = r.updated_by
`;

// Check whether a user can access a report.
async function findAccessibleReport(reportId, user, conn = pool) {
  let sql = REPORT_SELECT + " WHERE r.id = ?";
  const args = [reportId];

  if (user.role === "supervisor") {
    sql += ` AND EXISTS (
      SELECT 1
      FROM project_supervisors ps
      WHERE ps.project_id = r.project_id
        AND ps.supervisor_id = ?
    )`;
    args.push(user.id);
  } else if (user.role === "consultant" || user.role === "client") {
    sql += ` AND EXISTS (
      SELECT 1
      FROM report_shares rs
      WHERE rs.report_id = r.id
        AND rs.user_id = ?
    )`;
    args.push(user.id);
  }

  const [rows] = await conn.query(sql, args);
  return rows[0] ?? null;
}

async function ensureProjectAccess(projectId, user, conn = pool) {
  const [projects] = await conn.query(
    "SELECT id FROM projects WHERE id = ?",
    [projectId]
  );

  if (!projects.length) {
    throw notFound("Project not found.");
  }

  if (user.role === "head") return;

  if (user.role === "supervisor") {
    const [assignments] = await conn.query(
      `SELECT 1 FROM project_supervisors
       WHERE project_id = ? AND supervisor_id = ?`,
      [projectId, user.id]
    );

    if (!assignments.length) {
      throw forbidden("You are not assigned to this project.");
    }

    return;
  }

  throw forbidden("Your role cannot create reports for this project.");
}

async function ensureCanManageReport(report, user) {
  if (user.role === "head") return;

  if (user.role !== "supervisor") {
    throw forbidden("You cannot manage this report.");
  }

  if (report.created_by !== user.id) {
    throw forbidden("You can only edit reports you created.");
  }

  await ensureProjectAccess(report.project_id, user);
}

// A report can only be shared with an active project member.
async function ensureShareTarget(projectId, targetUserId, conn = pool) {
  const [users] = await conn.query(
    `SELECT id, role, is_active
     FROM users
     WHERE id = ?`,
    [targetUserId]
  );

  const target = users[0];

  if (!target || !target.is_active) {
    throw badRequest("The selected user does not exist or is inactive.");
  }

  if (!["client", "consultant", "supervisor"].includes(target.role)) {
    throw badRequest("Reports can only be shared with clients, consultants, or supervisors.");
  }

  let membershipSql;
  let args;

  if (target.role === "client") {
    membershipSql = `
      SELECT 1 FROM projects
      WHERE id = ?
        AND (client_id = ? OR id = (
          SELECT project_id FROM users WHERE id = ?
        ))
    `;
    args = [projectId, targetUserId, targetUserId];
  } else if (target.role === "consultant") {
    membershipSql = `
      SELECT 1 FROM projects
      WHERE id = ? AND consultant_id = ?
    `;
    args = [projectId, targetUserId];
  } else {
    membershipSql = `
      SELECT 1 FROM project_supervisors
      WHERE project_id = ? AND supervisor_id = ?
    `;
    args = [projectId, targetUserId];
  }

  const [membership] = await conn.query(membershipSql, args);

  if (!membership.length) {
    throw badRequest("The selected user is not a member of this project.");
  }
}

// GET /api/reports
// Head: all reports.
// Supervisor: reports for assigned projects.
// Client/consultant: reports explicitly shared with them.
router.get(
  "/",
  authorize("reports.view"),
  wrap(async (req, res) => {
    let sql = REPORT_SELECT;
    const args = [];

    if (req.user.role === "supervisor") {
      sql += ` WHERE EXISTS (
        SELECT 1 FROM project_supervisors ps
        WHERE ps.project_id = r.project_id
          AND ps.supervisor_id = ?
      )`;
      args.push(req.user.id);
    } else if (req.user.role === "client" || req.user.role === "consultant") {
      sql += ` WHERE EXISTS (
        SELECT 1 FROM report_shares rs
        WHERE rs.report_id = r.id
          AND rs.user_id = ?
      )`;
      args.push(req.user.id);
    }

    sql += " ORDER BY r.updated_at DESC, r.id DESC";

    const [rows] = await pool.query(sql, args);
    ok(res, rows.map(reportShape));
  })
);

// POST /api/reports
// Head Engineer or assigned supervisor creates a report.
router.post(
  "/",
  authorize("reports.create"),
  validate({
    projectId: { type: "int", required: true, min: 1, label: "Project ID" },
    title: { type: "string", required: true, min: 2, max: 200, label: "Title" },
    content: { type: "string", required: true, min: 1, max: 50000, label: "Content" },
    reportDate: { type: "date", required: true, label: "Report date" },
  }),
  wrap(async (req, res) => {
    const data = req.valid;

    const report = await withTransaction(async (conn) => {
      await ensureProjectAccess(data.projectId, req.user, conn);

      const [result] = await conn.query(
        `INSERT INTO reports
         (project_id, title, content, report_date, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          data.projectId,
          data.title,
          data.content,
          data.reportDate,
          req.user.id,
          req.user.id,
        ]
      );

      const reportId = result.insertId;

      await conn.query(
        `INSERT INTO report_versions
         (report_id, version_number, title, content, report_date, edited_by)
         VALUES (?, 1, ?, ?, ?, ?)`,
        [
          reportId,
          data.title,
          data.content,
          data.reportDate,
          req.user.id,
        ]
      );

      await logActivity({
        userId: req.user.id,
        action: "report_created",
        entityType: "report",
        entityId: reportId,
        details: {
          projectId: data.projectId,
          title: data.title,
          version: 1,
        },
      }, conn);

      const [rows] = await conn.query(
        REPORT_SELECT + " WHERE r.id = ?",
        [reportId]
      );

      return rows[0];
    });

    created(res, reportShape(report), "Report created successfully.");
  })
);

// GET /api/reports/:id
router.get(
  "/:id",
  authorize("reports.view"),
  idParam(),
  wrap(async (req, res) => {
    const report = await findAccessibleReport(
      Number(req.params.id),
      req.user
    );

    if (!report) {
      throw notFound("Report not found or you do not have access to it.");
    }

    ok(res, reportShape(report));
  })
);

// PATCH /api/reports/:id
// Every successful edit creates a permanent new version.
router.patch(
  "/:id",
  authorize("reports.edit"),
  idParam(),
  validate({
    title: { type: "string", min: 2, max: 200, label: "Title" },
    content: { type: "string", min: 1, max: 50000, label: "Content" },
    reportDate: { type: "date", label: "Report date" },
  }),
  wrap(async (req, res) => {
    const reportId = Number(req.params.id);
    const data = req.valid;

    const updated = await withTransaction(async (conn) => {
      const [existingRows] = await conn.query(
        "SELECT * FROM reports WHERE id = ? FOR UPDATE",
        [reportId]
      );

      const existing = existingRows[0];

      if (!existing) {
        throw notFound("Report not found.");
      }

      await ensureCanManageReport(existing, req.user);

      if (Object.keys(data).length === 0) {
        throw badRequest("Provide at least one field to update.");
      }

      const title = data.title ?? existing.title;
      const content = data.content ?? existing.content;
      const reportDate = data.reportDate ?? String(existing.report_date).slice(0, 10);

      const [versionRows] = await conn.query(
        `SELECT COALESCE(MAX(version_number), 0) AS currentVersion
         FROM report_versions
         WHERE report_id = ?`,
        [reportId]
      );

      const nextVersion = Number(versionRows[0].currentVersion) + 1;

      await conn.query(
        `UPDATE reports
         SET title = ?, content = ?, report_date = ?, updated_by = ?
         WHERE id = ?`,
        [title, content, reportDate, req.user.id, reportId]
      );

      await conn.query(
        `INSERT INTO report_versions
         (report_id, version_number, title, content, report_date, edited_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [reportId, nextVersion, title, content, reportDate, req.user.id]
      );

      await logActivity({
        userId: req.user.id,
        action: "report_updated",
        entityType: "report",
        entityId: reportId,
        details: {
          version: nextVersion,
          changedFields: Object.keys(data),
        },
      }, conn);

      const [rows] = await conn.query(
        REPORT_SELECT + " WHERE r.id = ?",
        [reportId]
      );

      return {
        report: rows[0],
        version: nextVersion,
      };
    });

    ok(
      res,
      {
        ...reportShape(updated.report),
        version: updated.version,
      },
      "Report updated successfully."
    );
  })
);

// GET /api/reports/:id/versions
router.get(
  "/:id/versions",
  authorize("reports.view"),
  idParam(),
  wrap(async (req, res) => {
    const reportId = Number(req.params.id);

    const report = await findAccessibleReport(reportId, req.user);

    if (!report) {
      throw notFound("Report not found or you do not have access to it.");
    }

    const [versions] = await pool.query(
      `SELECT rv.id, rv.report_id, rv.version_number, rv.title,
              rv.content, rv.report_date, rv.edited_by,
              u.name AS edited_by_name, rv.created_at
       FROM report_versions rv
       JOIN users u ON u.id = rv.edited_by
       WHERE rv.report_id = ?
       ORDER BY rv.version_number DESC`,
      [reportId]
    );

    ok(res, versions.map((version) => ({
      id: version.id,
      reportId: version.report_id,
      versionNumber: version.version_number,
      title: version.title,
      content: version.content,
      reportDate: version.report_date,
      editedBy: version.edited_by,
      editedByName: version.edited_by_name,
      createdAt: version.created_at,
    })));
  })
);

// POST /api/reports/:id/share
router.post(
  "/:id/share",
  authorize("reports.share"),
  idParam(),
  validate({
    userId: { type: "int", required: true, min: 1, label: "User ID" },
  }),
  wrap(async (req, res) => {
    const reportId = Number(req.params.id);
    const targetUserId = req.valid.userId;

    await withTransaction(async (conn) => {
      const [rows] = await conn.query(
        "SELECT * FROM reports WHERE id = ? FOR UPDATE",
        [reportId]
      );

      const report = rows[0];

      if (!report) {
        throw notFound("Report not found.");
      }

      await ensureCanManageReport(report, req.user);

      if (targetUserId === req.user.id) {
        throw badRequest("You cannot share a report with yourself.");
      }

      await ensureShareTarget(report.project_id, targetUserId, conn);

      const [existing] = await conn.query(
        `SELECT id FROM report_shares
         WHERE report_id = ? AND user_id = ?`,
        [reportId, targetUserId]
      );

      if (existing.length) {
        throw conflict("This report has already been shared with that user.");
      }

      await conn.query(
        `INSERT INTO report_shares (report_id, user_id, shared_by)
         VALUES (?, ?, ?)`,
        [reportId, targetUserId, req.user.id]
      );

      await logActivity({
        userId: req.user.id,
        action: "report_shared",
        entityType: "report",
        entityId: reportId,
        details: { sharedWithUserId: targetUserId },
      }, conn);
    });

    created(
      res,
      { reportId, userId: targetUserId },
      "Report shared successfully."
    );
  })
);

export default router;
