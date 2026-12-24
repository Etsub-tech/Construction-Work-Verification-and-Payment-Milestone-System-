import { Router } from "express";
import { authorize } from "../middleware/auth.js";
import { validate, idParam } from "../middleware/validate.js";
import { ok, created, wrap } from "../utils/respond.js";
import { inspectMilestone, listInspections, listPendingInspections } from "../services/milestones.js";

const router = Router();

// GET /api/inspections/pending - pending milestones awaiting Consultant inspection (Head can view all)
router.get(
  "/inspections/pending",
  authorize("inspections.view"),
  wrap(async (req, res) => {
    ok(res, await listPendingInspections(req.user));
  })
);

// GET /api/consultant/queue - alias matching existing frontend api.js path
router.get(
  "/consultant/queue",
  authorize("inspections.view"),
  wrap(async (req, res) => {
    ok(res, await listPendingInspections(req.user));
  })
);

// GET /api/inspections - inspection history for authorized projects
router.get(
  "/inspections",
  authorize("milestones.view"),
  validate(
    {
      projectId: { type: "int", min: 1 },
      decision: { type: "enum", values: ["approved", "rejected"] },
    },
    "query"
  ),
  wrap(async (req, res) => {
    ok(res, await listInspections(req.user, req.valid));
  })
);

// POST /api/milestones/:id/inspect - authorized Consultant approves or rejects a pending milestone
router.post(
  "/milestones/:id/inspect",
  idParam(),
  authorize("inspections.review"),
  validate({
    decision: { type: "enum", required: true, values: ["approved", "rejected"], label: "Decision" },
    comments: { type: "string", max: 5000, label: "Comments" },
    rejectionReason: { type: "string", max: 2000, label: "Rejection reason" },
    reworkDeadline: { type: "date", label: "Rework deadline" },
    inspectionDate: { type: "date", notFuture: true, label: "Inspection date" },
  }),
  wrap(async (req, res) => {
    const result = await inspectMilestone(req.user, Number(req.params.id), req.valid);
    const msg =
      req.valid.decision === "approved"
        ? "Milestone approved and marked payable."
        : "Milestone rejected and returned for rework.";
    created(res, result, msg);
  })
);

export default router;
