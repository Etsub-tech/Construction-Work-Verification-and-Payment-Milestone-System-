// SHARED UPLOAD SERVICE (PHO-01 to 05, NFR-03, NFR-04). Member 5 uses saveEvidence() for milestone evidence.
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { pool } from "../config/db.js";
import { badRequest, notFound } from "../utils/AppError.js";
import { toIso } from "../utils/respond.js";
import { assertOwnProject, ownProjects } from "./projectAccess.js";
import { TYPES, fileProblem } from "./fileRules.js";

const DIR = path.resolve(process.env.UPLOAD_DIR || "./uploads");

/** The caller must have checked that the user is a supervisor. Project ownership is checked here. */
export async function saveEvidence({ user, projectId, milestoneId = null, submissionId = null, buffer, mime, takenOn, description, uploadKey }) {
  await assertOwnProject(user, projectId);
  const problem = fileProblem(buffer, mime);
  if (problem) throw badRequest(problem);
  if (milestoneId) {
    const [m] = await pool.query("SELECT 1 FROM milestones WHERE id = ? AND project_id = ?", [milestoneId, projectId]);
    if (!m.length) throw badRequest("That milestone does not belong to this project.");
  }
  const key = uploadKey || crypto.randomUUID();
  const find = () => pool.query("SELECT id FROM evidence_files WHERE uploaded_by = ? AND upload_key = ?", [user.id, key]);
  const [[before]] = await find();
  if (before) return { id: before.id };               // a retry of an upload that already arrived

  await fs.mkdir(DIR, { recursive: true });
  const fileName = `${crypto.randomUUID()}.${TYPES[mime].ext}`;  // never the user's own file name
  await fs.writeFile(path.join(DIR, fileName), buffer);
  try {
    const [r] = await pool.query(
      `INSERT INTO evidence_files (project_id, milestone_id, submission_id, file_name, mime_type, size_bytes, taken_on, description, upload_key, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [projectId, milestoneId, submissionId, fileName, mime, buffer.length, takenOn, description, key, user.id]);
    return { id: r.insertId };
  } catch (err) {
    await fs.rm(path.join(DIR, fileName), { force: true });
    if (err.code === "ER_DUP_ENTRY") { const [[row]] = await find(); return { id: row.id }; }
    throw err;
  }
}

/** PHO-05: photos of one project; the page groups them by milestone. */
export async function listEvidence(user, projectId) {
  await assertOwnProject(user, projectId);
  const [rows] = await pool.query(
    `SELECT e.id, e.milestone_id AS milestoneId, m.name AS milestone, e.mime_type AS mime, e.taken_on AS takenOn,
            e.description, u.name AS uploadedBy, e.uploaded_at
       FROM evidence_files e JOIN users u ON u.id = e.uploaded_by LEFT JOIN milestones m ON m.id = e.milestone_id
      WHERE e.project_id = ? ORDER BY m.id, e.taken_on DESC, e.id DESC`, [projectId]);
  return rows.map(({ uploaded_at, ...r }) => ({ ...r, uploadedAt: toIso(uploaded_at) }));
}

export async function findFile(user, id) {
  const own = ownProjects(user);
  const [rows] = await pool.query(
    `SELECT e.file_name, e.mime_type FROM evidence_files e JOIN projects p ON p.id = e.project_id
      WHERE e.id = ? AND ${own.sql}`, [id, ...own.args]);
  if (!rows.length) throw notFound("File not found.");
  return { path: path.join(DIR, rows[0].file_name), mime: rows[0].mime_type };
}
