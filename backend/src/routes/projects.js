
import { Router } from "express";
import { pool, withTransaction } from "../config/db.js";
import { authorize } from "../middleware/auth.js";
import { validate, idParam } from "../middleware/validate.js";
import { badRequest, notFound } from "../utils/AppError.js";
import { ok, created, wrap } from "../utils/respond.js";
import { logActivity } from "../services/activityLog.js";

const router = Router();

const PROJECT_STATUSES = ["planned", "ongoing", "completed", "on_hold"];

const projectShape = (p) => ({
  id: p.id,
  name: p.name,
  location: p.location,
  description: p.description,
  startDate: p.start_date,
  plannedEndDate: p.planned_end_date,
  contractValue: p.contract_value,
  projectType: p.project_type,
  status: p.status,
  clientId: p.client_id,
  clientName: p.client_name ?? null,
  consultantId: p.consultant_id,
  consultantName: p.consultant_name ?? null,
  createdAt: p.created_at,
});

const PROJECT_SELECT = `
  SELECT p.*,
         c.name AS client_name,
         co.name AS consultant_name
  FROM projects p
  LEFT JOIN users c ON c.id = p.client_id
  LEFT JOIN users co ON co.id = p.consultant_id
`;

async function validateConsultant(consultantId, conn = pool) {
  if (consultantId === undefined) return;

  if (consultantId === null) return;

  const [rows] = await conn.query(
    `SELECT id, role, is_active
     FROM users
     WHERE id = ?`,
    [consultantId]
  );

  const consultant = rows[0];

  if (!consultant || consultant.role !== "consultant") {
    throw badRequest("The selected user is not a consultant.");
  }

  if (!consultant.is_active) {
    throw badRequest("Cannot assign an inactive consultant.");
  }
}

// Check whether the current user can view a project.
async function findVisibleProject(id, user) {
  let sql = PROJECT_SELECT + " WHERE p.id = ?";
  const args = [id];

  if (user.role === "supervisor") {
    sql += ` AND EXISTS (
      SELECT 1 FROM project_supervisors ps
      WHERE ps.project_id = p.id
        AND ps.supervisor_id = ?
    )`;
    args.push(user.id);
  } else if (user.role === "consultant") {
    sql += " AND p.consultant_id = ?";
    args.push(user.id);
  } else if (user.role === "client") {
    sql += " AND (p.client_id = ? OR p.id = ?)";
    args.push(user.id, user.projectId);
  }

  const [rows] = await pool.query(sql, args);
  return rows[0];
}

// GET /api/projects
router.get(
  "/",
  authorize("projects.view"),
  validate({
    q: { type: "string", max: 100 },
    status: { type: "enum", values: PROJECT_STATUSES },
  }, "query"),
  wrap(async (req, res) => {
    const { q, status } = req.valid;

    let sql = PROJECT_SELECT;
    const where = [];
    const args = [];

    if (req.user.role === "supervisor") {
      where.push(`EXISTS (
        SELECT 1 FROM project_supervisors ps
        WHERE ps.project_id = p.id
          AND ps.supervisor_id = ?
      )`);
      args.push(req.user.id);
    } else if (req.user.role === "consultant") {
      where.push("p.consultant_id = ?");
      args.push(req.user.id);
    } else if (req.user.role === "client") {
      where.push("(p.client_id = ? OR p.id = ?)");
      args.push(req.user.id, req.user.projectId);
    }

    if (q) {
      where.push("(p.name LIKE ? OR p.location LIKE ?)");
      args.push(`%${q}%`, `%${q}%`);
    }

    if (status) {
      where.push("p.status = ?");
      args.push(status);
    }

    if (where.length) {
      sql += " WHERE " + where.join(" AND ");
    }

    sql += " ORDER BY p.created_at DESC, p.id DESC";

    const [rows] = await pool.query(sql, args);
    ok(res, rows.map(projectShape));
  })
);

// GET /api/projects/:id
router.get(
  "/:id",
  authorize("projects.view"),
  idParam(),
  wrap(async (req, res) => {
    const project = await findVisibleProject(
      Number(req.params.id),
      req.user
    );

    if (!project) {
      throw notFound("Project not found or you do not have access to it.");
    }

    ok(res, projectShape(project));
  })
);

// POST /api/projects
// Head Engineer creates a project.
router.post(
  "/",
  authorize("projects.manage"),
  validate({
    name: {
      type: "string",
      required: true,
      min: 2,
      max: 150,
      label: "Project name",
    },
    location: { type: "string", max: 200 },
    description: { type: "string", max: 5000 },
    startDate: { type: "date", label: "Start date" },
    plannedEndDate: { type: "date", label: "Planned end date" },
    contractValue: {
      type: "money",
      required: true,
      label: "Contract value",
    },
    projectType: { type: "string", max: 60, label: "Project type" },
    consultantId: { type: "int", min: 1, label: "Consultant" },
  }),
  wrap(async (req, res) => {
    const data = req.valid;

    if (
      data.startDate &&
      data.plannedEndDate &&
      data.plannedEndDate < data.startDate
    ) {
      throw badRequest(
        "Planned end date cannot be earlier than the start date."
      );
    }

    const project = await withTransaction(async (conn) => {
      await validateConsultant(data.consultantId, conn);

      const [result] = await conn.query(
        `INSERT INTO projects
         (name, location, description, start_date, planned_end_date,
          contract_value, project_type, consultant_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          data.name,
          data.location ?? null,
          data.description ?? null,
          data.startDate ?? null,
          data.plannedEndDate ?? null,
          data.contractValue,
          data.projectType ?? null,
          data.consultantId ?? null,
        ]
      );

      await logActivity({
        userId: req.user.id,
        action: "project_created",
        entityType: "project",
        entityId: result.insertId,
        details: {
          name: data.name,
          consultantId: data.consultantId ?? null,
        },
      }, conn);

      const [rows] = await conn.query(
        PROJECT_SELECT + " WHERE p.id = ?",
        [result.insertId]
      );

      return rows[0];
    });

    created(
      res,
      projectShape(project),
      "Project created successfully."
    );
  })
);

// PATCH /api/projects/:id
// Head Engineer edits project details and consultant assignment.
router.patch(
  "/:id",
  authorize("projects.manage"),
  idParam(),
  validate({
    name: { type: "string", min: 2, max: 150, label: "Project name" },
    location: { type: "string", max: 200 },
    description: { type: "string", max: 5000 },
    startDate: { type: "date", label: "Start date" },
    plannedEndDate: { type: "date", label: "Planned end date" },
    contractValue: { type: "money", label: "Contract value" },
    projectType: { type: "string", max: 60, label: "Project type" },
    consultantId: { type: "int", min: 1, label: "Consultant" },
  }),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const data = req.valid;

    const [existingRows] = await pool.query(
      "SELECT * FROM projects WHERE id = ?",
      [id]
    );

    const existing = existingRows[0];

    if (!existing) {
      throw notFound("Project not found.");
    }

    if (Object.keys(data).length === 0) {
      throw badRequest("Provide at least one project field to update.");
    }

    const startDate = data.startDate ?? existing.start_date;
    const endDate = data.plannedEndDate ?? existing.planned_end_date;

    if (startDate && endDate && endDate < startDate) {
      throw badRequest(
        "Planned end date cannot be earlier than the start date."
      );
    }

    const columns = {
      name: "name",
      location: "location",
      description: "description",
      startDate: "start_date",
      plannedEndDate: "planned_end_date",
      contractValue: "contract_value",
      projectType: "project_type",
      consultantId: "consultant_id",
    };

    const updated = await withTransaction(async (conn) => {
      await validateConsultant(data.consultantId, conn);

      const fields = Object.keys(data);
      const assignments = fields.map(
        (field) => `${columns[field]} = ?`
      );
      const values = fields.map((field) => data[field]);

      await conn.query(
        `UPDATE projects
         SET ${assignments.join(", ")}
         WHERE id = ?`,
        [...values, id]
      );

      await logActivity({
        userId: req.user.id,
        action: "project_updated",
        entityType: "project",
        entityId: id,
        details: { changedFields: fields },
      }, conn);

      const [rows] = await conn.query(
        PROJECT_SELECT + " WHERE p.id = ?",
        [id]
      );

      return rows[0];
    });

    ok(res, projectShape(updated), "Project updated successfully.");
  })
);

// PATCH /api/projects/:id/status
router.patch(
  "/:id/status",
  authorize("projects.manage"),
  idParam(),
  validate({
    status: {
      type: "enum",
      required: true,
      values: PROJECT_STATUSES,
    },
  }),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.valid;

    const [rows] = await pool.query(
      "SELECT id, status FROM projects WHERE id = ?",
      [id]
    );

    if (!rows.length) {
      throw notFound("Project not found.");
    }

    const previousStatus = rows[0].status;

    if (previousStatus === status) {
      throw badRequest("The project already has this status.");
    }

    await withTransaction(async (conn) => {
      await conn.query(
        "UPDATE projects SET status = ? WHERE id = ?",
        [status, id]
      );

      await logActivity({
        userId: req.user.id,
        action: "project_status_changed",
        entityType: "project",
        entityId: id,
        details: { from: previousStatus, to: status },
      }, conn);
    });

    ok(
      res,
      { id, status },
      "Project status updated successfully."
    );
  })
);

export default router;
