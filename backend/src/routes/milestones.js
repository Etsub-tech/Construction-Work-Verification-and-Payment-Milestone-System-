import { Router } from "express";
import { authorize } from "../middleware/auth.js";
import { validate, idParam } from "../middleware/validate.js";
import { ok, created, wrap } from "../utils/respond.js";
import { badRequest } from "../utils/AppError.js";
import { getMilestonePaymentEligibility } from "../services/milestoneCheck.js";
import { assertOwnProject } from "../services/projectAccess.js";
import {
  createMilestone,
  deleteMilestone,
  getMilestoneDetail,
  getProjectProgressTimeline,
  listAccessibleMilestones,
  listProjectMilestones,
  submitMilestone,
  updateMilestone,
} from "../services/milestones.js";

const router = Router();
const STATUS_VALUES = [
  "not_started",
  "in_progress",
  "pending_review",
  "approved",
  "rejected",
  "NOT_STARTED",
  "IN_PROGRESS",
  "PENDING_REVIEW",
  "APPROVED",
  "REJECTED",
];

// GET /api/milestones - all milestones for projects accessible to the logged-in user
router.get(
  "/milestones",
  authorize("milestones.view"),
  validate(
    {
      projectId: { type: "int", min: 1 },
      status: { type: "enum", values: STATUS_VALUES },
    },
    "query"
  ),
  wrap(async (req, res) => {
    ok(res, await listAccessibleMilestones(req.user, req.valid));
  })
);

// GET /api/projects/:projectId/milestones - project milestones, progress summary & contract allocation
router.get(
  "/projects/:projectId/milestones",
  idParam("projectId"),
  authorize("milestones.view"),
  validate({ status: { type: "enum", values: STATUS_VALUES } }, "query"),
  wrap(async (req, res) => {
    ok(res, await listProjectMilestones(req.user, Number(req.params.projectId), req.valid));
  })
);

// POST /api/projects/:projectId/milestones - Head Engineer creates a milestone
router.post(
  "/projects/:projectId/milestones",
  idParam("projectId"),
  authorize("milestones.manage"),
  validate({
    name: { type: "string", required: true, min: 2, max: 150, label: "Milestone name" },
    description: { type: "string", max: 5000, label: "Description" },
    deadline: { type: "date", label: "Deadline" },
    agreedAmount: { type: "money", required: true, label: "Agreed amount" },
    status: { type: "enum", values: ["not_started", "in_progress", "NOT_STARTED", "IN_PROGRESS"] },
  }),
  wrap(async (req, res) => {
    const milestone = await createMilestone(req.user, Number(req.params.projectId), req.valid);
    created(res, milestone, "Milestone created successfully.");
  })
);

// GET /api/projects/:projectId/progress - progress & timeline summary (amounts hidden from supervisors)
router.get(
  "/projects/:projectId/progress",
  idParam("projectId"),
  authorize("milestones.view"),
  wrap(async (req, res) => {
    ok(res, await getProjectProgressTimeline(req.user, Number(req.params.projectId)));
  })
);

// GET /api/client/project - client's own project timeline & financial summary
router.get(
  "/client/project",
  authorize("payments.release"),
  wrap(async (req, res) => {
    if (!req.user.projectId) {
      throw badRequest("Your account is not linked to a project.");
    }
    ok(res, await getProjectProgressTimeline(req.user, req.user.projectId));
  })
);

// GET /api/milestones/:id - full detail including submissions, evidence, inspections, and status history
router.get(
  "/milestones/:id",
  idParam(),
  authorize("milestones.view"),
  wrap(async (req, res) => {
    ok(res, await getMilestoneDetail(req.user, Number(req.params.id)));
  })
);

// PATCH /api/milestones/:id - Head Engineer updates milestone details (amount locked after first submission)
router.patch(
  "/milestones/:id",
  idParam(),
  authorize("milestones.manage"),
  validate({
    name: { type: "string", min: 2, max: 150, label: "Milestone name" },
    description: { type: "string", max: 5000, label: "Description" },
    deadline: { type: "date", label: "Deadline" },
    agreedAmount: { type: "money", label: "Agreed amount" },
    reworkDeadline: { type: "date", label: "Rework deadline" },
    status: { type: "enum", values: STATUS_VALUES },
    reason: { type: "string", max: 500, label: "Reason" },
  }),
  wrap(async (req, res) => {
    ok(res, await updateMilestone(req.user, Number(req.params.id), req.valid), "Milestone updated successfully.");
  })
);

// DELETE /api/milestones/:id - Head Engineer deletes an unused, unlocked milestone
router.delete(
  "/milestones/:id",
  idParam(),
  authorize("milestones.manage"),
  wrap(async (req, res) => {
    ok(res, await deleteMilestone(req.user, Number(req.params.id)), "Milestone deleted successfully.");
  })
);

// POST /api/milestones/:id/submissions - assigned Supervisor submits or resubmits milestone for inspection
router.post(
  "/milestones/:id/submissions",
  idParam(),
  authorize("milestones.submit"),
  validate({
    note: { type: "string", required: true, min: 1, max: 5000, label: "Submission note" },
  }),
  wrap(async (req, res) => {
    const result = await submitMilestone(req.user, Number(req.params.id), {
      note: req.valid.note,
      evidenceIds: req.body.evidenceIds,
      files: req.body.files,
    });
    created(res, result, "Milestone submitted for inspection.");
  })
);

// GET /api/milestones/:id/submissions - submission history and evidence for authorized users
router.get(
  "/milestones/:id/submissions",
  idParam(),
  authorize("milestones.view"),
  wrap(async (req, res) => {
    const detail = await getMilestoneDetail(req.user, Number(req.params.id));
    ok(res, detail.submissions);
  })
);

// GET /api/milestones/:id/history - append-only status change history
router.get(
  "/milestones/:id/history",
  idParam(),
  authorize("milestones.view"),
  wrap(async (req, res) => {
    const detail = await getMilestoneDetail(req.user, Number(req.params.id));
    ok(res, detail.statusHistory);
  })
);

// GET /api/milestones/:id/payable - payment eligibility helper endpoint backed by isMilestoneApproved logic
router.get(
  "/milestones/:id/payable",
  idParam(),
  authorize("milestones.view"),
  wrap(async (req, res) => {
    const eligibility = await getMilestonePaymentEligibility(Number(req.params.id));
    if (!eligibility.exists) {
      return ok(res, eligibility);
    }
    await assertOwnProject(req.user, eligibility.projectId);
    if (req.user.role === "supervisor") {
      const { agreedAmount: _hidden, ...safe } = eligibility;
      return ok(res, safe);
    }
    ok(res, eligibility);
  })
);

export default router;
