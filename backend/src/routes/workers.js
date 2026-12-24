import { Router } from "express";
import { authorize } from "../middleware/auth.js";
import { validate, idParam } from "../middleware/validate.js";
import { ok, created, wrap } from "../utils/respond.js";
import { GENDERS, WORKER_TYPES, VERIFICATION } from "../services/workerRules.js";
import * as workers from "../services/workers.js";

// Workers (Member 3). Mounted in routes/index.js as api.use("/workers", workers), after authenticate.
// Privacy (WM-X1, NFR-20): every route needs "workers.view" (head, supervisor). Consultants and
// clients get 403, so no worker data or national ID reaches them through this router.
const router = Router();
router.use(authorize("workers.view"));

const nameRule = { type: "string", min: 2, max: 120, label: "Full name" };
const nationalIdRule = { type: "string", max: 30, label: "National ID" };

// ---------- fixed paths first, so they are not read as a worker id

// GET /api/workers?q=&nationalId=&trade=&status=&page=&limit=   (WM-S1; HeadVerifications.jsx calls it with no filters)
router.get("/", validate({
  q: { type: "string", max: 120 },
  nationalId: { type: "string", max: 30 },
  trade: { type: "string", max: 80 },
  status: { type: "enum", values: VERIFICATION },
  page: { type: "int", min: 1 },
  limit: { type: "int", min: 1, max: 500 },
}, "query"), wrap(async (req, res) => ok(res, await workers.searchWorkers(req.valid))));

// POST /api/workers   register (WM-R1 to R5, BR-1, BR-2)
router.post("/", authorize("workers.register"), validate({
  nationalId: { ...nationalIdRule, required: true },
  name: { ...nameRule, required: true },
  gender: { type: "enum", values: GENDERS, label: "Gender" },
  dateOfBirth: { type: "date", label: "Date of birth" },
  phone: { type: "string", max: 25, label: "Phone" },
  address: { type: "string", max: 255, label: "Address" },
  trade: { type: "string", max: 80, label: "Trade" },
  workerType: { type: "enum", values: WORKER_TYPES, label: "Worker type" },
}), wrap(async (req, res) =>
  created(res, await workers.registerWorker(req.user, req.valid), "Worker registered. Waiting for the Head Engineer to verify.")));

// GET /api/workers/pending   (WM-V1)
router.get("/pending", authorize("workers.verify"), wrap(async (_req, res) => ok(res, await workers.listPending())));

// GET /api/workers/project/:projectId?status=active|ended|all   (WM-A4)
router.get("/project/:projectId", idParam("projectId"), validate({ status: { type: "enum", values: ["active", "ended", "all"] } }, "query"),
  wrap(async (req, res) => ok(res, await workers.listProjectWorkers(req.user, Number(req.params.projectId), req.valid.status))));

// POST /api/workers/project/:projectId   assign (WM-A1 to A3, BR-3, PRJ-08)
router.post("/project/:projectId", authorize("workers.assign"), idParam("projectId"), validate({
  workerId: { type: "int", required: true, min: 1, label: "Worker" },
  siteRole: { type: "string", required: true, max: 80, label: "Site role" },
  startDate: { type: "date", label: "Start date" },
}), wrap(async (req, res) => {
  const result = await workers.assignWorker(req.user, Number(req.params.projectId), req.valid);
  created(res, result, result.warning ? `Worker assigned. ${result.warning}` : "Worker assigned.");
}));

// PATCH /api/workers/assignments/:id/end   (WM-A6, WM-A7)
router.patch("/assignments/:id/end", authorize("workers.assign"), idParam(), validate({
  endDate: { type: "date", label: "End date" },
  outcome: { type: "enum", values: ["completed", "removed"], label: "Outcome" },
}), wrap(async (req, res) => ok(res, await workers.endAssignment(req.user, Number(req.params.id), req.valid), "Assignment ended.")));

// ---------- one worker

// GET /api/workers/:id   profile (WM-S2, WM-V4)
router.get("/:id", idParam(), wrap(async (req, res) => ok(res, await workers.getProfile(Number(req.params.id)))));

// GET /api/workers/:id/assignments   (WM-A5)
router.get("/:id/assignments", idParam(), wrap(async (req, res) => ok(res, await workers.listWorkerAssignments(Number(req.params.id)))));

// PATCH /api/workers/:id   supervisor: phone, address, trade; head: nationalId, name (WM-R6)
router.patch("/:id", authorize("workers.edit"), idParam(), validate({
  nationalId: nationalIdRule,
  name: nameRule,
  phone: { type: "string", max: 25, label: "Phone" },
  address: { type: "string", max: 255, label: "Address" },
  trade: { type: "string", max: 80, label: "Trade" },
}), wrap(async (req, res) => ok(res, await workers.editWorker(req.user, Number(req.params.id), req.valid), "Worker updated.")));

// DELETE /api/workers/:id   only a worker with no history (WM-R7, BR-6)
router.delete("/:id", authorize("workers.edit"), idParam(), wrap(async (req, res) =>
  ok(res, await workers.deleteWorker(req.user, Number(req.params.id)), "Worker deleted.")));

// PATCH /api/workers/:id/verify   { approved: true|false, reason? }   (WM-V2, WM-V3)
// Matches frontend api.js verifyWorker(id, approved). data.status is "Verified" or "Rejected".
router.patch("/:id/verify", authorize("workers.verify"), idParam(), validate({
  approved: { type: "enum", required: true, values: [true, false], label: "approved" },
  reason: { type: "string", max: 255, label: "Reason" },
}), wrap(async (req, res) => {
  const worker = await workers.verifyWorker(req.user, Number(req.params.id), req.valid);
  ok(res, worker, req.valid.approved ? "Worker verified. They can now be assigned." : "Worker rejected.");
}));

// POST /api/workers/:id/resubmit   corrected rejected worker back to pending (WM-V5)
router.post("/:id/resubmit", authorize("workers.edit"), idParam(), wrap(async (req, res) =>
  ok(res, await workers.resubmitWorker(req.user, Number(req.params.id)), "Sent back to the Head Engineer for checking.")));

// POST /api/workers/:id/revoke   { reason }   verified -> rejected; refused while assigned (WM-V6, BR-4)
router.post("/:id/revoke", authorize("workers.verify"), idParam(), validate({
  reason: { type: "string", required: true, max: 255, label: "Reason" },
}), wrap(async (req, res) =>
  ok(res, await workers.revokeVerification(req.user, Number(req.params.id), req.valid), "Verification withdrawn.")));

export default router;