import { Router } from "express";
import { authorize } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { ok, wrap } from "../utils/respond.js";
import { listOwnProjects } from "../services/projectAccess.js";
import * as attendance from "../services/attendance.js";

const router = Router();
const id = { type: "int", min: 1 };
const range = { projectId: id, workerId: id, from: { type: "date" }, to: { type: "date" } };

router.get("/projects", authorize("attendance.view"), wrap(async (req, res) => ok(res, await listOwnProjects(req.user))));

router.get("/sheet", authorize("attendance.take"),
  validate({ projectId: { ...id, required: true }, date: { type: "date" } }, "query"),
  wrap(async (req, res) => ok(res, await attendance.getSheet(req.user, req.valid.projectId, req.valid.date))));

// Body: { projectId, date, reason?, records: [{ workerId, status }] }
router.post("/", authorize("attendance.take"),
  validate({ projectId: { ...id, required: true }, date: { type: "date", required: true }, reason: { type: "string", max: 255 } }),
  wrap(async (req, res) =>
    ok(res, await attendance.saveDay(req.user, { ...req.valid, records: req.body.records }), "Attendance saved.")));

router.get("/", authorize("attendance.view"), validate(range, "query"),
  wrap(async (req, res) => ok(res, await attendance.listAttendance(req.user, req.valid))));

router.get("/days-worked", authorize("attendance.view"), validate(range, "query"),
  wrap(async (req, res) => ok(res, await attendance.daysWorked(req.user, req.valid))));

export default router;
