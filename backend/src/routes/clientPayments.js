import { Router } from "express";
import { authorize } from "../middleware/auth.js";
import { validate, idParam } from "../middleware/validate.js";
import { ok, created, wrap, toIso } from "../utils/respond.js";
import { roleCan } from "../config/permissions.js";
import { badRequest } from "../utils/AppError.js";
import { assertProjectAccess, listAllMilestoneReleases, listMilestoneReleases, listReleases, recordRelease } from "../services/releaseService.js";

const router = Router();

// POST /api/client/payments: the client records a release for an approved milestone of their own project
router.post("/client/payments", authorize("payments.release"), validate({
  milestoneId: { type: "int", required: true, min: 1, label: "Milestone" },
  amount: { type: "money", required: true, label: "Amount" },
  date: { type: "date", required: true, notFuture: true, label: "Payment date" },
  reference: { type: "string", required: true, max: 120, label: "Reference" },
}), wrap(async (req, res) => {
  if (!req.user.projectId) throw badRequest("Your account is not linked to a project.");
  created(res, await recordRelease(req.user, req.valid), "Payment release recorded.");
}));

// GET /api/client/milestones: the client's own project, with release status
router.get("/client/milestones", authorize("payments.release"), wrap(async (req, res) => {
  if (!req.user.projectId) throw badRequest("Your account is not linked to a project.");
  ok(res, await listMilestoneReleases(req.user.projectId, true));
}));

// GET /api/milestone-releases: every milestone the user may see, with release status
// (head: all projects with amounts, supervisor: assigned projects, status only)
router.get("/milestone-releases", authorize("releases.view.status"), wrap(async (req, res) => {
  ok(res, await listAllMilestoneReleases(req.user));
}));

// GET /api/projects/:id/milestone-releases: not / partly / fully released per milestone.
// Head and client see amounts too; supervisors (own projects only) see the status.
router.get("/projects/:id/milestone-releases", idParam(), authorize("releases.view.status"), wrap(async (req, res) => {
  const projectId = Number(req.params.id);
  await assertProjectAccess(req.user, projectId);
  ok(res, await listMilestoneReleases(projectId, roleCan(req.user.role, "releases.view.full")));
}));

// GET /api/projects/:id/client-payments: history of releases (head and the project's client)
router.get("/projects/:id/client-payments", idParam(), authorize("releases.view.full"), wrap(async (req, res) => {
  const projectId = Number(req.params.id);
  await assertProjectAccess(req.user, projectId);
  const rows = await listReleases(projectId);
  ok(res, rows.map((r) => ({ id: r.id, milestoneId: r.milestone_id, milestone: r.milestone, amount: Number(r.amount),
    date: r.payment_date, reference: r.reference, releasedBy: r.released_by, releasedAt: toIso(r.released_at) })));
}));

export default router;