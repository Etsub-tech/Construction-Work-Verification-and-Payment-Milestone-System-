import express, { Router } from "express";
import { pool } from "../config/db.js";
import { authorize } from "../middleware/auth.js";
import { validate, idParam } from "../middleware/validate.js";
import { ok, created, wrap } from "../utils/respond.js";
import { assertOwnProject, listOwnProjects } from "../services/projectAccess.js";
import * as uploads from "../services/uploads.js";

const router = Router();
router.use(authorize("photos.view"));
const id = { type: "int", min: 1 };
const project = validate({ projectId: { ...id, required: true } }, "query");

router.get("/projects", wrap(async (req, res) => ok(res, await listOwnProjects(req.user))));

router.get("/milestones", project, wrap(async (req, res) => {
  await assertOwnProject(req.user, req.valid.projectId);
  const [rows] = await pool.query("SELECT id, name FROM milestones WHERE project_id = ? ORDER BY id", [req.valid.projectId]);
  ok(res, rows);
}));

router.get("/", project, wrap(async (req, res) => ok(res, await uploads.listEvidence(req.user, req.valid.projectId))));

router.get("/:id/file", idParam(), wrap(async (req, res, next) => {
  const file = await uploads.findFile(req.user, Number(req.params.id));
  res.type(file.mime).set("Cache-Control", "private, max-age=3600");
  res.sendFile(file.path, (err) => err && next(err));
}));

// The body is the file itself; the details are in the query string.
router.post("/", authorize("photos.upload"),
  validate({
    projectId: { ...id, required: true }, milestoneId: id,
    takenOn: { type: "date", required: true, notFuture: true, label: "Photo date" },
    description: { type: "string", required: true, max: 255, label: "Short description" },
    uploadKey: { type: "string", max: 64 },
  }, "query"),
  express.raw({ type: () => true, limit: "20mb" }),
  wrap(async (req, res) => created(res, await uploads.saveEvidence({
    ...req.valid, user: req.user, buffer: req.body, mime: req.get("content-type"),
  }), "Uploaded.")));

export default router;
