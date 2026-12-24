// Member 5: Milestones, Submissions, Evidence Linking, Inspections, Rework, Status History, and Progress.
import { pool, withTransaction } from "../config/db.js";
import { badRequest, conflict, forbidden, notFound, unprocessable } from "../utils/AppError.js";
import { toCents, fromCents } from "../utils/money.js";
import { toIso } from "../utils/respond.js";
import { logActivity } from "./activityLog.js";
import { assertOwnProject, ownProjects } from "./projectAccess.js";
import { isSupervisorAssigned } from "./assignmentCheck.js";
import { releaseStatus } from "./releaseService.js";
import { saveEvidence } from "./uploads.js";
import { fileProblem } from "./fileRules.js";
import { getActiveHeadUserIds, notifyUsers } from "./notifications.js";
import {
  PHOTO_MIMES,
  amountUpdateProblem,
  canHeadChangeStatus,
  computeContractSummary,
  computeMilestonePayableAmount,
  computeProjectProgress,
  contractCapCheck,
  deleteMilestoneProblem,
  inspectionInputProblem,
  inspectionStatusProblem,
  normalizeMilestoneStatus,
  submissionInputProblem,
  submissionStatusProblem,
} from "./milestoneRules.js";

function canSeeAmounts(role) {
  return role === "head" || role === "client" || role === "consultant";
}

function shapeEvidence(e) {
  return {
    id: e.id,
    projectId: e.project_id,
    milestoneId: e.milestone_id,
    submissionId: e.submission_id,
    mime: e.mime_type,
    kind: PHOTO_MIMES.includes(e.mime_type) ? "photo" : "video",
    sizeBytes: e.size_bytes,
    takenOn: e.taken_on,
    description: e.description,
    uploadedBy: e.uploaded_by_name ?? e.uploaded_by,
    uploadedAt: toIso(e.uploaded_at),
    fileUrl: `/api/photos/${e.id}/file`,
  };
}

function shapeInspection(i) {
  if (!i) return null;
  return {
    id: i.id,
    milestoneId: i.milestone_id,
    submissionId: i.submission_id,
    projectId: i.project_id,
    decision: i.decision,
    comments: i.comments,
    rejectionReason: i.rejection_reason,
    reworkDeadline: i.rework_deadline,
    inspectionDate: i.inspection_date,
    inspectedById: i.inspected_by,
    inspectedByName: i.inspector_name ?? null,
    inspectedAt: toIso(i.inspected_at),
  };
}

function shapeMilestone(row, { includeAmounts = true, latestSubmission = null, latestInspection = null } = {}) {
  const releasedCents = toCents(row.released_amount ?? 0);
  const agreedCents = toCents(row.agreed_amount ?? 0);
  const item = {
    id: row.id,
    projectId: row.project_id,
    projectName: row.project_name ?? null,
    name: row.name,
    description: row.description,
    deadline: row.deadline,
    status: row.status,
    agreedAmountLocked: Boolean(row.agreed_amount_locked),
    amountLockedAt: toIso(row.amount_locked_at),
    reworkCount: Number(row.rework_count ?? 0),
    reworkDeadline: row.rework_deadline,
    submissionCount: Number(row.submission_count ?? 0),
    isPayable: row.status === "approved",
    releaseStatus: releaseStatus(releasedCents, agreedCents),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };

  if (includeAmounts) {
    const pay = computeMilestonePayableAmount(row, row.released_amount ?? 0);
    item.agreedAmount = pay.agreedAmount;
    item.releasedAmount = pay.releasedAmount;
    item.remainingAmount = fromCents(Math.max(0, agreedCents - releasedCents));
    item.payableAmount = pay.payableAmount;
  }

  if (latestSubmission) {
    item.latestSubmission = latestSubmission;
  }
  if (latestInspection) {
    item.latestInspection = latestInspection;
  }
  return item;
}

async function recordStatusHistory(
  { milestoneId, projectId, submissionId = null, inspectionId = null, previousStatus = null, newStatus, changedBy, reason = null },
  conn = pool
) {
  await conn.query(
    `INSERT INTO milestone_status_history
       (milestone_id, project_id, submission_id, inspection_id, previous_status, new_status, changed_by, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [milestoneId, projectId, submissionId, inspectionId, previousStatus, newStatus, changedBy, reason]
  );
}

/**
 * Validate inline base64 evidence files before touching the database or filesystem.
 */
function parseInlineFiles(files = []) {
  if (!Array.isArray(files)) throw badRequest("files must be an array.");
  if (files.length > 10) throw badRequest("You can attach at most 10 files per submission.");

  return files.map((file, idx) => {
    if (!file || typeof file !== "object") {
      throw badRequest(`Invalid file entry at position ${idx + 1}.`);
    }
    const mime = typeof file.mime === "string" ? file.mime.trim().toLowerCase() : "";
    const description = typeof file.description === "string" ? file.description.trim() : "";
    const takenOn = typeof file.takenOn === "string" ? file.takenOn.trim() : new Date().toISOString().slice(0, 10);
    const uploadKey = typeof file.uploadKey === "string" && file.uploadKey.trim() ? file.uploadKey.trim().slice(0, 64) : undefined;

    if (!description) throw badRequest(`File ${idx + 1} needs a short description.`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(takenOn)) throw badRequest(`File ${idx + 1} takenOn must be YYYY-MM-DD.`);
    if (takenOn > new Date().toISOString().slice(0, 10)) throw badRequest(`File ${idx + 1} date cannot be in the future.`);
    if (typeof file.contentBase64 !== "string" || !file.contentBase64.trim()) {
      throw badRequest(`File ${idx + 1} contentBase64 is required.`);
    }

    const rawBase64 = file.contentBase64.replace(/^data:[^;]+;base64,/, "").trim();
    const buffer = Buffer.from(rawBase64, "base64");
    const problem = fileProblem(buffer, mime);
    if (problem) throw badRequest(`File ${idx + 1}: ${problem}`);

    return { mime, description: description.slice(0, 255), takenOn, uploadKey, buffer };
  });
}

async function fetchProjectMilestonesWithTotals(projectId) {
  const [rows] = await pool.query(
    `SELECT m.*,
            p.name AS project_name,
            COALESCE((SELECT SUM(cp.amount) FROM client_payments cp WHERE cp.milestone_id = m.id), 0) AS released_amount,
            (SELECT COUNT(*) FROM milestone_submissions ms WHERE ms.milestone_id = m.id) AS submission_count
       FROM milestones m
       JOIN projects p ON p.id = m.project_id
      WHERE m.project_id = ?
      ORDER BY m.deadline IS NULL, m.deadline ASC, m.id ASC`,
    [projectId]
  );
  return rows;
}

/**
 * List milestones for a project, including summary progress and contract allocation (amounts hidden from supervisors).
 */
export async function listProjectMilestones(user, projectId, { status } = {}) {
  await assertOwnProject(user, projectId);
  const [[project]] = await pool.query(
    `SELECT p.id, p.name, p.location, p.status, p.contract_value, p.start_date, p.planned_end_date,
            COALESCE((SELECT SUM(cp.amount) FROM client_payments cp WHERE cp.project_id = p.id), 0) AS released_amount
       FROM projects p
      WHERE p.id = ?`,
    [projectId]
  );
  if (!project) throw notFound("Project not found.");

  const allRows = await fetchProjectMilestonesWithTotals(projectId);
  let filteredRows = allRows;
  if (status) {
    const normalized = normalizeMilestoneStatus(status);
    if (!normalized) throw badRequest("Invalid milestone status filter.");
    filteredRows = allRows.filter((r) => r.status === normalized);
  }

  const includeAmounts = canSeeAmounts(user.role);
  const progress = computeProjectProgress(allRows, project.contract_value);
  const summary = {
    projectId: project.id,
    projectName: project.name,
    projectStatus: project.status,
    progress: progress.progress,
    financialProgress: progress.financialProgress,
    completedMilestones: progress.completedMilestones,
    totalMilestones: progress.totalMilestones,
    statusCounts: progress.statusCounts,
  };

  if (includeAmounts) {
    summary.contract = computeContractSummary({
      contractValue: project.contract_value,
      releasedAmount: project.released_amount,
      approvedAmount: progress.approvedAmount,
      allocatedAmount: progress.allocatedAmount,
    });
    summary.allocatedPercent = progress.allocatedPercent;
  }

  return {
    summary,
    milestones: filteredRows.map((row) => shapeMilestone(row, { includeAmounts })),
  };
}

/**
 * List all milestones across projects visible to the authenticated user.
 */
export async function listAccessibleMilestones(user, { projectId, status } = {}) {
  const own = ownProjects(user);
  const where = [own.sql];
  const args = [...own.args];

  if (projectId) {
    where.push("m.project_id = ?");
    args.push(projectId);
  }
  if (status) {
    const normalized = normalizeMilestoneStatus(status);
    if (!normalized) throw badRequest("Invalid milestone status filter.");
    where.push("m.status = ?");
    args.push(normalized);
  }

  const [rows] = await pool.query(
    `SELECT m.*,
            p.name AS project_name,
            COALESCE((SELECT SUM(cp.amount) FROM client_payments cp WHERE cp.milestone_id = m.id), 0) AS released_amount,
            (SELECT COUNT(*) FROM milestone_submissions ms WHERE ms.milestone_id = m.id) AS submission_count
       FROM milestones m
       JOIN projects p ON p.id = m.project_id
      WHERE ${where.join(" AND ")}
      ORDER BY p.name ASC, m.deadline IS NULL, m.deadline ASC, m.id ASC`,
    args
  );

  const includeAmounts = canSeeAmounts(user.role);
  return rows.map((row) => shapeMilestone(row, { includeAmounts }));
}

/**
 * Full milestone detail including submission history, evidence, inspection history, and status history.
 */
export async function getMilestoneDetail(user, milestoneId) {
  const [rows] = await pool.query(
    `SELECT m.*,
            p.name AS project_name,
            p.contract_value,
            p.consultant_id,
            p.client_id,
            COALESCE((SELECT SUM(cp.amount) FROM client_payments cp WHERE cp.milestone_id = m.id), 0) AS released_amount,
            (SELECT COUNT(*) FROM milestone_submissions ms WHERE ms.milestone_id = m.id) AS submission_count
       FROM milestones m
       JOIN projects p ON p.id = m.project_id
      WHERE m.id = ?`,
    [milestoneId]
  );
  if (!rows.length) throw notFound("Milestone not found.");
  const m = rows[0];
  await assertOwnProject(user, m.project_id);

  const [submissions] = await pool.query(
    `SELECT ms.*, u.name AS submitter_name
       FROM milestone_submissions ms
       JOIN users u ON u.id = ms.submitted_by
      WHERE ms.milestone_id = ?
      ORDER BY ms.submission_number DESC`,
    [milestoneId]
  );

  const [evidenceRows] = await pool.query(
    `SELECT e.*, u.name AS uploaded_by_name
       FROM evidence_files e
       JOIN users u ON u.id = e.uploaded_by
      WHERE e.milestone_id = ?
      ORDER BY e.id ASC`,
    [milestoneId]
  );

  const [inspectionRows] = await pool.query(
    `SELECT mi.*, u.name AS inspector_name
       FROM milestone_inspections mi
       JOIN users u ON u.id = mi.inspected_by
      WHERE mi.milestone_id = ?
      ORDER BY mi.id DESC`,
    [milestoneId]
  );

  const [historyRows] = await pool.query(
    `SELECT h.*, u.name AS changed_by_name, u.role AS changed_by_role
       FROM milestone_status_history h
       JOIN users u ON u.id = h.changed_by
      WHERE h.milestone_id = ?
      ORDER BY h.changed_at DESC, h.id DESC`,
    [milestoneId]
  );

  const evidenceBySubmission = new Map();
  const unlinkedEvidence = [];
  for (const e of evidenceRows) {
    const shaped = shapeEvidence(e);
    if (e.submission_id) {
      if (!evidenceBySubmission.has(e.submission_id)) evidenceBySubmission.set(e.submission_id, []);
      evidenceBySubmission.get(e.submission_id).push(shaped);
    } else {
      unlinkedEvidence.push(shaped);
    }
  }

  const inspectionBySubmission = new Map();
  for (const i of inspectionRows) {
    inspectionBySubmission.set(i.submission_id, shapeInspection(i));
  }

  const shapedSubmissions = submissions.map((s) => ({
    id: s.id,
    milestoneId: s.milestone_id,
    projectId: s.project_id,
    submissionNumber: s.submission_number,
    note: s.note,
    isResubmission: Boolean(s.is_resubmission),
    submittedById: s.submitted_by,
    submittedByName: s.submitter_name,
    submittedAt: toIso(s.submitted_at),
    evidence: evidenceBySubmission.get(s.id) || [],
    inspection: inspectionBySubmission.get(s.id) || null,
  }));

  const shapedInspections = inspectionRows.map(shapeInspection);
  const shapedHistory = historyRows.map((h) => ({
    id: h.id,
    milestoneId: h.milestone_id,
    submissionId: h.submission_id,
    inspectionId: h.inspection_id,
    previousStatus: h.previous_status,
    newStatus: h.new_status,
    changedById: h.changed_by,
    changedByName: h.changed_by_name,
    changedByRole: h.changed_by_role,
    reason: h.reason,
    changedAt: toIso(h.changed_at),
  }));

  const includeAmounts = canSeeAmounts(user.role);
  const base = shapeMilestone(m, {
    includeAmounts,
    latestSubmission: shapedSubmissions[0] || null,
    latestInspection: shapedInspections[0] || null,
  });

  return {
    ...base,
    submissions: shapedSubmissions,
    inspections: shapedInspections,
    unlinkedEvidence,
    statusHistory: shapedHistory,
  };
}

/**
 * Create a milestone for a project (Head Engineer only).
 * Locks the project row inside a transaction to prevent concurrent allocations exceeding contract_value.
 */
export async function createMilestone(user, projectId, data) {
  return withTransaction(async (conn) => {
    const [projects] = await conn.query(
      "SELECT id, name, contract_value FROM projects WHERE id = ? FOR UPDATE",
      [projectId]
    );
    const project = projects[0];
    if (!project) throw notFound("Project not found.");

    const [[{ allocated }]] = await conn.query(
      "SELECT COALESCE(SUM(agreed_amount), 0) AS allocated FROM milestones WHERE project_id = ?",
      [projectId]
    );

    const cap = contractCapCheck({
      contractValue: project.contract_value,
      otherAllocated: allocated,
      candidateAmount: data.agreedAmount,
    });
    if (!cap.ok) {
      throw unprocessable(cap.message, {
        contractValue: cap.contractValue,
        allocatedAmount: cap.allocatedAmount,
        remainingAmount: cap.remainingAmount,
      });
    }

    const status = data.status ? normalizeMilestoneStatus(data.status) : "not_started";
    if (status && !["not_started", "in_progress"].includes(status)) {
      throw badRequest("A new milestone can only start with status not_started or in_progress.");
    }

    const [ins] = await conn.query(
      `INSERT INTO milestones
         (project_id, name, description, deadline, agreed_amount, agreed_amount_locked, status, rework_count, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, 0, ?, 0, ?, ?)`,
      [
        projectId,
        data.name,
        data.description ?? null,
        data.deadline ?? null,
        data.agreedAmount,
        status,
        user.id,
        user.id,
      ]
    );

    await logActivity(
      {
        userId: user.id,
        action: "milestone_created",
        entityType: "milestone",
        entityId: ins.insertId,
        details: {
          projectId,
          projectName: project.name,
          name: data.name,
          status,
          agreedAmount: fromCents(toCents(data.agreedAmount)),
          deadline: data.deadline ?? null,
        },
      },
      conn
    );

    const [[createdRow]] = await conn.query(
      `SELECT m.*, p.name AS project_name, 0 AS released_amount, 0 AS submission_count
         FROM milestones m JOIN projects p ON p.id = m.project_id
        WHERE m.id = ?`,
      [ins.insertId]
    );
    return shapeMilestone(createdRow, { includeAmounts: true });
  });
}

/**
 * Update milestone details (Head Engineer only).
 * Enforces agreed amount lock after first submission and contract value cap with FOR UPDATE.
 */
export async function updateMilestone(user, milestoneId, data) {
  if (!Object.keys(data).length) {
    throw badRequest("Provide at least one milestone field to update.");
  }

  return withTransaction(async (conn) => {
    const [msRows] = await conn.query("SELECT * FROM milestones WHERE id = ? FOR UPDATE", [milestoneId]);
    const existing = msRows[0];
    if (!existing) throw notFound("Milestone not found.");

    const [projects] = await conn.query(
      "SELECT id, name, contract_value FROM projects WHERE id = ? FOR UPDATE",
      [existing.project_id]
    );
    const project = projects[0];

    // Check amount lock rule before any change
    if (data.agreedAmount !== undefined) {
      const lockProblem = amountUpdateProblem(existing, data.agreedAmount);
      if (lockProblem) throw conflict(lockProblem);

      const [[{ otherAllocated }]] = await conn.query(
        "SELECT COALESCE(SUM(agreed_amount), 0) AS otherAllocated FROM milestones WHERE project_id = ? AND id <> ?",
        [existing.project_id, milestoneId]
      );
      const cap = contractCapCheck({
        contractValue: project.contract_value,
        otherAllocated,
        candidateAmount: data.agreedAmount,
      });
      if (!cap.ok) {
        throw unprocessable(cap.message, {
          contractValue: cap.contractValue,
          allocatedAmount: cap.allocatedAmount,
          remainingAmount: cap.remainingAmount,
        });
      }
    }

    let nextStatus = undefined;
    if (data.status !== undefined) {
      nextStatus = normalizeMilestoneStatus(data.status);
      if (!nextStatus) throw badRequest("Invalid milestone status.");
      if (nextStatus === existing.status) throw badRequest("The milestone already has this status.");
      if (!canHeadChangeStatus(existing.status, nextStatus)) {
        throw conflict(
          `Cannot change milestone status directly from ${existing.status} to ${nextStatus}. Use the submission or inspection workflow.`
        );
      }
    }

    const colMap = {
      name: "name",
      description: "description",
      deadline: "deadline",
      agreedAmount: "agreed_amount",
      reworkDeadline: "rework_deadline",
    };

    const sets = [];
    const values = [];
    const changedFields = [];
    for (const [key, col] of Object.entries(colMap)) {
      if (data[key] !== undefined) {
        sets.push(`${col} = ?`);
        values.push(data[key]);
        changedFields.push(key);
      }
    }
    if (nextStatus !== undefined) {
      sets.push("status = ?");
      values.push(nextStatus);
      changedFields.push("status");
    }
    if (!changedFields.length) {
      throw badRequest("Provide at least one milestone field to update.");
    }

    sets.push("updated_by = ?");
    values.push(user.id);

    await conn.query(`UPDATE milestones SET ${sets.join(", ")} WHERE id = ?`, [...values, milestoneId]);

    if (nextStatus !== undefined) {
      await recordStatusHistory(
        {
          milestoneId,
          projectId: existing.project_id,
          previousStatus: existing.status,
          newStatus: nextStatus,
          changedBy: user.id,
          reason: data.reason || "Status updated by Head Engineer.",
        },
        conn
      );
    }

    await logActivity(
      {
        userId: user.id,
        action: "milestone_updated",
        entityType: "milestone",
        entityId: milestoneId,
        details: {
          projectId: existing.project_id,
          changedFields,
          ...(nextStatus !== undefined ? { from: existing.status, to: nextStatus } : {}),
        },
      },
      conn
    );

    const [[updated]] = await conn.query(
      `SELECT m.*,
              p.name AS project_name,
              COALESCE((SELECT SUM(cp.amount) FROM client_payments cp WHERE cp.milestone_id = m.id), 0) AS released_amount,
              (SELECT COUNT(*) FROM milestone_submissions ms WHERE ms.milestone_id = m.id) AS submission_count
         FROM milestones m JOIN projects p ON p.id = m.project_id
        WHERE m.id = ?`,
      [milestoneId]
    );
    return shapeMilestone(updated, { includeAmounts: true });
  });
}

/**
 * Delete a milestone only if it has no submissions, inspections, payments, or locked amount.
 */
export async function deleteMilestone(user, milestoneId) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query("SELECT * FROM milestones WHERE id = ? FOR UPDATE", [milestoneId]);
    const existing = rows[0];
    if (!existing) throw notFound("Milestone not found.");

    const [[{ subCount }]] = await conn.query(
      "SELECT COUNT(*) AS subCount FROM milestone_submissions WHERE milestone_id = ?",
      [milestoneId]
    );
    const [[{ inspCount }]] = await conn.query(
      "SELECT COUNT(*) AS inspCount FROM milestone_inspections WHERE milestone_id = ?",
      [milestoneId]
    );
    const [[{ payCount }]] = await conn.query(
      "SELECT COUNT(*) AS payCount FROM client_payments WHERE milestone_id = ?",
      [milestoneId]
    );
    const [[{ evCount }]] = await conn.query(
      "SELECT COUNT(*) AS evCount FROM evidence_files WHERE milestone_id = ?",
      [milestoneId]
    );
    const [[{ histCount }]] = await conn.query(
      "SELECT COUNT(*) AS histCount FROM milestone_status_history WHERE milestone_id = ?",
      [milestoneId]
    );

    const hasHistory = subCount > 0 || inspCount > 0 || payCount > 0 || evCount > 0 || histCount > 0;
    const problem = deleteMilestoneProblem(existing, hasHistory);
    if (problem) throw conflict(problem);

    await conn.query("DELETE FROM milestones WHERE id = ?", [milestoneId]);

    await logActivity(
      {
        userId: user.id,
        action: "milestone_deleted",
        entityType: "milestone",
        entityId: milestoneId,
        details: { projectId: existing.project_id, name: existing.name },
      },
      conn
    );

    return { id: milestoneId, deleted: true };
  });
}

/**
 * Submit (or resubmit after rejection) a milestone for Consultant inspection.
 * Only the assigned Supervisor may submit. Reuses Member 4's uploads.saveEvidence() for files.
 */
export async function submitMilestone(user, milestoneId, { note, evidenceIds = [], files = [] }) {
  if (user.role !== "supervisor") {
    throw forbidden("Only an assigned supervisor can submit a milestone for inspection.");
  }

  const normalizedEvidenceIds = Array.isArray(evidenceIds)
    ? [...new Set(evidenceIds.map((v) => Number(v)))]
    : [];
  if (normalizedEvidenceIds.some((n) => !Number.isInteger(n) || n < 1)) {
    throw badRequest("evidenceIds must contain valid positive integer IDs.");
  }

  // Validate inline base64 files (if any) BEFORE opening the transaction.
  const parsedFiles = parseInlineFiles(files);

  // Quick pre-check of milestone & assignment before saving any inline files to disk.
  const [[preMs]] = await pool.query(
    `SELECT m.id, m.project_id, m.status, m.name
       FROM milestones m
      WHERE m.id = ?`,
    [milestoneId]
  );
  if (!preMs) throw notFound("Milestone not found.");
  const assigned = await isSupervisorAssigned(user.id, preMs.project_id);
  if (!assigned) throw forbidden("You are not assigned to this project.");

  const statusErr = submissionStatusProblem(preMs.status);
  if (statusErr) throw conflict(statusErr);

  // Gather MIME types for existing referenced evidence IDs (must belong to same project & be unlinked).
  let existingEvidence = [];
  if (normalizedEvidenceIds.length) {
    const placeholders = normalizedEvidenceIds.map(() => "?").join(", ");
    const [evRows] = await pool.query(
      `SELECT id, project_id, milestone_id, submission_id, mime_type, uploaded_by
         FROM evidence_files
        WHERE id IN (${placeholders})`,
      normalizedEvidenceIds
    );
    if (evRows.length !== normalizedEvidenceIds.length) {
      throw badRequest("One or more referenced evidence files were not found.");
    }
    for (const ev of evRows) {
      if (ev.project_id !== preMs.project_id) {
        throw forbidden("Evidence file does not belong to this project.");
      }
      if (ev.submission_id !== null) {
        throw conflict(`Evidence file #${ev.id} is already attached to a previous submission.`);
      }
      if (ev.milestone_id !== null && ev.milestone_id !== preMs.id) {
        throw badRequest(`Evidence file #${ev.id} belongs to a different milestone.`);
      }
    }
    existingEvidence = evRows;
  }

  const allMimes = [
    ...existingEvidence.map((e) => e.mime_type),
    ...parsedFiles.map((f) => f.mime),
  ];
  const inputErr = submissionInputProblem({ note, evidenceMimes: allMimes });
  if (inputErr) throw badRequest(inputErr);

  // Save any inline files via Member 4's existing upload service FIRST (so they have evidence_files IDs)
  const newlySavedIds = [];
  for (const file of parsedFiles) {
    const saved = await saveEvidence({
      user,
      projectId: preMs.project_id,
      milestoneId: preMs.id,
      submissionId: null,
      buffer: file.buffer,
      mime: file.mime,
      takenOn: file.takenOn,
      description: file.description,
      uploadKey: file.uploadKey,
    });
    newlySavedIds.push(saved.id);
  }

  const allEvidenceIds = [...new Set([...normalizedEvidenceIds, ...newlySavedIds])];

  return withTransaction(async (conn) => {
    const [msRows] = await conn.query(
      "SELECT * FROM milestones WHERE id = ? FOR UPDATE",
      [milestoneId]
    );
    const ms = msRows[0];
    if (!ms) throw notFound("Milestone not found.");

    const stillAssigned = await isSupervisorAssigned(user.id, ms.project_id, conn);
    if (!stillAssigned) throw forbidden("You are not assigned to this project.");

    const txStatusErr = submissionStatusProblem(ms.status);
    if (txStatusErr) throw conflict(txStatusErr);

    const [[project]] = await conn.query(
      "SELECT id, name, consultant_id FROM projects WHERE id = ?",
      [ms.project_id]
    );

    // Re-check all evidence IDs under lock so two concurrent submissions cannot claim the same file.
    const placeholders = allEvidenceIds.map(() => "?").join(", ");
    const [lockedEv] = await conn.query(
      `SELECT id, project_id, milestone_id, submission_id, mime_type
         FROM evidence_files
        WHERE id IN (${placeholders})
        FOR UPDATE`,
      allEvidenceIds
    );
    if (lockedEv.length !== allEvidenceIds.length) {
      throw badRequest("One or more evidence files could not be verified.");
    }
    for (const ev of lockedEv) {
      if (ev.project_id !== ms.project_id) throw forbidden("Evidence file does not belong to this project.");
      if (ev.submission_id !== null) throw conflict(`Evidence file #${ev.id} is already attached to another submission.`);
      if (ev.milestone_id !== null && ev.milestone_id !== ms.id) {
        throw badRequest(`Evidence file #${ev.id} belongs to a different milestone.`);
      }
    }

    const lockedCheck = submissionInputProblem({
      note,
      evidenceMimes: lockedEv.map((e) => e.mime_type),
    });
    if (lockedCheck) throw badRequest(lockedCheck);

    const [[{ maxNum }]] = await conn.query(
      "SELECT COALESCE(MAX(submission_number), 0) AS maxNum FROM milestone_submissions WHERE milestone_id = ?",
      [milestoneId]
    );
    const submissionNumber = Number(maxNum) + 1;
    const isResubmission = ms.status === "rejected" || submissionNumber > 1;
    const trimmedNote = note.trim();

    const [subIns] = await conn.query(
      `INSERT INTO milestone_submissions
         (milestone_id, project_id, submission_number, note, is_resubmission, submitted_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [milestoneId, ms.project_id, submissionNumber, trimmedNote, isResubmission ? 1 : 0, user.id]
    );
    const submissionId = subIns.insertId;

    await conn.query(
      `UPDATE evidence_files
          SET milestone_id = ?, submission_id = ?
        WHERE id IN (${placeholders})`,
      [ms.id, submissionId, ...allEvidenceIds]
    );

    // Lock agreed amount on first submission and move status to pending_review.
    await conn.query(
      `UPDATE milestones
          SET status = 'pending_review',
              agreed_amount_locked = 1,
              amount_locked_at = COALESCE(amount_locked_at, CURRENT_TIMESTAMP),
              updated_by = ?
        WHERE id = ?`,
      [user.id, milestoneId]
    );

    await recordStatusHistory(
      {
        milestoneId,
        projectId: ms.project_id,
        submissionId,
        previousStatus: ms.status,
        newStatus: "pending_review",
        changedBy: user.id,
        reason: isResubmission
          ? `Resubmission #${submissionNumber}: ${trimmedNote}`
          : `Submitted for inspection: ${trimmedNote}`,
      },
      conn
    );

    await logActivity(
      {
        userId: user.id,
        action: isResubmission ? "milestone_resubmitted" : "milestone_submitted",
        entityType: "milestone",
        entityId: milestoneId,
        details: {
          projectId: ms.project_id,
          projectName: project.name,
          submissionId,
          submissionNumber,
          evidenceCount: allEvidenceIds.length,
        },
      },
      conn
    );

    // Notify assigned Consultant and all active Head Engineers (with dedupeKey).
    const headIds = await getActiveHeadUserIds(conn);
    const recipients = [...headIds];
    if (project.consultant_id) recipients.push(project.consultant_id);
    const notifType = isResubmission ? "milestone_resubmitted" : "milestone_submitted";
    const notifTitle = isResubmission
      ? `Milestone resubmitted: ${ms.name}`
      : `Milestone submitted: ${ms.name}`;
    const notifMessage = `${user.name} ${isResubmission ? "resubmitted" : "submitted"} "${ms.name}" on ${project.name} (submission #${submissionNumber}) with ${allEvidenceIds.length} evidence file(s).`;

    await notifyUsers(
      recipients,
      {
        projectId: ms.project_id,
        milestoneId,
        submissionId,
        type: notifType,
        title: notifTitle,
        message: notifMessage,
        dedupeKey: `${notifType}:sub${submissionId}`,
      },
      conn
    );

    const [[subRow]] = await conn.query(
      `SELECT ms.*, u.name AS submitter_name
         FROM milestone_submissions ms
         JOIN users u ON u.id = ms.submitted_by
        WHERE ms.id = ?`,
      [submissionId]
    );
    const [evRows] = await conn.query(
      `SELECT e.*, u.name AS uploaded_by_name
         FROM evidence_files e
         JOIN users u ON u.id = e.uploaded_by
        WHERE e.submission_id = ?
        ORDER BY e.id ASC`,
      [submissionId]
    );

    return {
      submission: {
        id: subRow.id,
        milestoneId: subRow.milestone_id,
        projectId: subRow.project_id,
        submissionNumber: subRow.submission_number,
        note: subRow.note,
        isResubmission: Boolean(subRow.is_resubmission),
        submittedById: subRow.submitted_by,
        submittedByName: subRow.submitter_name,
        submittedAt: toIso(subRow.submitted_at),
        evidence: evRows.map(shapeEvidence),
      },
      milestoneStatus: "pending_review",
      agreedAmountLocked: true,
    };
  });
}

/**
 * List pending milestones awaiting inspection by the authenticated Consultant (or all pending for Head).
 */
export async function listPendingInspections(user) {
  let where = "m.status = 'pending_review'";
  const args = [];
  if (user.role === "consultant") {
    where += " AND p.consultant_id = ?";
    args.push(user.id);
  } else if (user.role !== "head") {
    throw forbidden("You do not have access to the inspection queue.");
  }

  const [rows] = await pool.query(
    `SELECT m.*,
            p.name AS project_name,
            p.location AS project_location,
            ms.id AS latest_submission_id,
            ms.submission_number,
            ms.note AS submission_note,
            ms.is_resubmission,
            ms.submitted_by,
            ms.submitted_at,
            u.name AS submitted_by_name,
            (SELECT COUNT(*) FROM evidence_files e WHERE e.submission_id = ms.id AND e.mime_type LIKE 'image/%') AS photo_count,
            (SELECT COUNT(*) FROM evidence_files e WHERE e.submission_id = ms.id AND e.mime_type LIKE 'video/%') AS video_count
       FROM milestones m
       JOIN projects p ON p.id = m.project_id
       LEFT JOIN milestone_submissions ms
              ON ms.id = (SELECT ms2.id FROM milestone_submissions ms2 WHERE ms2.milestone_id = m.id ORDER BY ms2.submission_number DESC LIMIT 1)
       LEFT JOIN users u ON u.id = ms.submitted_by
      WHERE ${where}
      ORDER BY ms.submitted_at ASC, m.deadline IS NULL, m.deadline ASC, m.id ASC`,
    args
  );

  return rows.map((r) => ({
    milestoneId: r.id,
    projectId: r.project_id,
    projectName: r.project_name,
    projectLocation: r.project_location,
    name: r.name,
    description: r.description,
    deadline: r.deadline,
    agreedAmount: Number(r.agreed_amount),
    status: r.status,
    reworkCount: Number(r.rework_count ?? 0),
    latestSubmission: r.latest_submission_id
      ? {
          id: r.latest_submission_id,
          submissionNumber: r.submission_number,
          note: r.submission_note,
          isResubmission: Boolean(r.is_resubmission),
          submittedById: r.submitted_by,
          submittedByName: r.submitted_by_name,
          submittedAt: toIso(r.submitted_at),
          photoCount: Number(r.photo_count),
          videoCount: Number(r.video_count),
        }
      : null,
  }));
}

/**
 * Inspect a pending milestone (authorized Consultant only).
 * Records an immutable decision, updates milestone status, logs history/activity, and notifies stakeholders.
 */
export async function inspectMilestone(
  user,
  milestoneId,
  { decision, comments = null, rejectionReason = null, reworkDeadline = null, inspectionDate = null }
) {
  if (user.role !== "consultant") {
    throw forbidden("Only the assigned consultant can inspect milestones.");
  }

  return withTransaction(async (conn) => {
    const [msRows] = await conn.query(
      "SELECT * FROM milestones WHERE id = ? FOR UPDATE",
      [milestoneId]
    );
    const ms = msRows[0];
    if (!ms) throw notFound("Milestone not found.");

    const [[project]] = await conn.query(
      "SELECT id, name, consultant_id, client_id FROM projects WHERE id = ?",
      [ms.project_id]
    );
    if (!project || Number(project.consultant_id) !== Number(user.id)) {
      throw forbidden("You are not the assigned consultant for this project.");
    }

    const statusErr = inspectionStatusProblem(ms.status);
    if (statusErr) throw conflict(statusErr);

    const [subRows] = await conn.query(
      `SELECT * FROM milestone_submissions
        WHERE milestone_id = ?
        ORDER BY submission_number DESC
        LIMIT 1
        FOR UPDATE`,
      [milestoneId]
    );
    const latestSub = subRows[0];
    if (!latestSub) {
      throw conflict("This milestone has no submission to inspect.");
    }

    const [existingInsp] = await conn.query(
      "SELECT id FROM milestone_inspections WHERE submission_id = ?",
      [latestSub.id]
    );
    if (existingInsp.length) {
      throw conflict("This submission has already been inspected. Inspection decisions are immutable.");
    }

    const inputErr = inspectionInputProblem({
      decision,
      rejectionReason,
      inspectorId: user.id,
      submittedBy: latestSub.submitted_by,
    });
    if (inputErr) {
      if (Number(user.id) === Number(latestSub.submitted_by)) throw forbidden(inputErr);
      throw badRequest(inputErr);
    }

    const today = new Date().toISOString().slice(0, 10);
    const effectiveDate = inspectionDate || today;
    if (effectiveDate > today) {
      throw badRequest("Inspection date cannot be in the future.");
    }
    if (decision === "rejected" && reworkDeadline && reworkDeadline < effectiveDate) {
      throw badRequest("Rework deadline cannot be earlier than the inspection date.");
    }

    const trimmedComments = typeof comments === "string" && comments.trim() ? comments.trim() : null;
    const trimmedReason =
      decision === "rejected" && typeof rejectionReason === "string" ? rejectionReason.trim() : null;
    const appliedReworkDeadline = decision === "rejected" ? reworkDeadline || null : null;

    const [inspIns] = await conn.query(
      `INSERT INTO milestone_inspections
         (milestone_id, submission_id, project_id, inspected_by, decision, comments, rejection_reason, rework_deadline, inspection_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        milestoneId,
        latestSub.id,
        ms.project_id,
        user.id,
        decision,
        trimmedComments,
        trimmedReason,
        appliedReworkDeadline,
        effectiveDate,
      ]
    );
    const inspectionId = inspIns.insertId;

    if (decision === "approved") {
      await conn.query(
        `UPDATE milestones
            SET status = 'approved',
                rework_deadline = NULL,
                updated_by = ?
          WHERE id = ?`,
        [user.id, milestoneId]
      );
    } else {
      await conn.query(
        `UPDATE milestones
            SET status = 'rejected',
                rework_count = rework_count + 1,
                rework_deadline = ?,
                updated_by = ?
          WHERE id = ?`,
        [appliedReworkDeadline, user.id, milestoneId]
      );
    }

    await recordStatusHistory(
      {
        milestoneId,
        projectId: ms.project_id,
        submissionId: latestSub.id,
        inspectionId,
        previousStatus: ms.status,
        newStatus: decision,
        changedBy: user.id,
        reason: decision === "rejected" ? trimmedReason : trimmedComments || "Approved by consultant.",
      },
      conn
    );

    await logActivity(
      {
        userId: user.id,
        action: decision === "approved" ? "milestone_approved" : "milestone_rejected",
        entityType: "milestone",
        entityId: milestoneId,
        details: {
          projectId: ms.project_id,
          projectName: project.name,
          submissionId: latestSub.id,
          inspectionId,
          decision,
          inspectionDate: effectiveDate,
          ...(trimmedReason ? { rejectionReason: trimmedReason } : {}),
          ...(appliedReworkDeadline ? { reworkDeadline: appliedReworkDeadline } : {}),
        },
      },
      conn
    );

    // Notify submitter Supervisor, active Head Engineers, and (on approval) the Client.
    const headIds = await getActiveHeadUserIds(conn);
    const recipients = [latestSub.submitted_by, ...headIds];
    if (decision === "approved" && project.client_id) recipients.push(project.client_id);

    const notifType = decision === "approved" ? "milestone_approved" : "milestone_rejected";
    const notifTitle =
      decision === "approved"
        ? `Milestone approved: ${ms.name}`
        : `Milestone rejected for rework: ${ms.name}`;
    const notifMessage =
      decision === "approved"
        ? `${user.name} approved "${ms.name}" on ${project.name}. It is now eligible for payment release.`
        : `${user.name} rejected "${ms.name}" on ${project.name}. Reason: ${trimmedReason}`;

    await notifyUsers(
      recipients,
      {
        projectId: ms.project_id,
        milestoneId,
        submissionId: latestSub.id,
        type: notifType,
        title: notifTitle,
        message: notifMessage,
        dedupeKey: `${notifType}:insp${inspectionId}`,
      },
      conn
    );

    const [[inspRow]] = await conn.query(
      `SELECT mi.*, u.name AS inspector_name
         FROM milestone_inspections mi
         JOIN users u ON u.id = mi.inspected_by
        WHERE mi.id = ?`,
      [inspectionId]
    );
    const [[updatedMs]] = await conn.query(
      "SELECT status, rework_count, rework_deadline FROM milestones WHERE id = ?",
      [milestoneId]
    );

    return {
      inspection: shapeInspection(inspRow),
      milestone: {
        id: milestoneId,
        status: updatedMs.status,
        reworkCount: Number(updatedMs.rework_count),
        reworkDeadline: updatedMs.rework_deadline,
        isPayable: updatedMs.status === "approved",
      },
    };
  });
}

/**
 * List inspection history visible to the current user (optional projectId / decision filter).
 */
export async function listInspections(user, { projectId, decision } = {}) {
  const own = ownProjects(user);
  const where = [own.sql];
  const args = [...own.args];

  if (projectId) {
    where.push("mi.project_id = ?");
    args.push(projectId);
  }
  if (decision) {
    where.push("mi.decision = ?");
    args.push(decision);
  }

  const [rows] = await pool.query(
    `SELECT mi.*, u.name AS inspector_name, m.name AS milestone_name, p.name AS project_name,
            ms.submission_number
       FROM milestone_inspections mi
       JOIN projects p ON p.id = mi.project_id
       JOIN milestones m ON m.id = mi.milestone_id
       JOIN milestone_submissions ms ON ms.id = mi.submission_id
       JOIN users u ON u.id = mi.inspected_by
      WHERE ${where.join(" AND ")}
      ORDER BY mi.inspected_at DESC, mi.id DESC`,
    args
  );

  return rows.map((r) => ({
    ...shapeInspection(r),
    milestoneName: r.milestone_name,
    projectName: r.project_name,
    submissionNumber: r.submission_number,
  }));
}

/**
 * Project progress and client timeline endpoint.
 * Returns milestone statuses, progress percentage, and financial summary (amounts hidden from supervisors).
 */
export async function getProjectProgressTimeline(user, projectId) {
  await assertOwnProject(user, projectId);
  const [[project]] = await pool.query(
    `SELECT p.id, p.name, p.location, p.status, p.start_date, p.planned_end_date, p.contract_value,
            COALESCE((SELECT SUM(cp.amount) FROM client_payments cp WHERE cp.project_id = p.id), 0) AS released_amount
       FROM projects p
      WHERE p.id = ?`,
    [projectId]
  );
  if (!project) throw notFound("Project not found.");

  const rows = await fetchProjectMilestonesWithTotals(projectId);
  const progress = computeProjectProgress(rows, project.contract_value);
  const includeAmounts = canSeeAmounts(user.role);

  const response = {
    project: {
      id: project.id,
      name: project.name,
      location: project.location,
      status: project.status,
      startDate: project.start_date,
      plannedEndDate: project.planned_end_date,
    },
    progress: progress.progress,
    financialProgress: progress.financialProgress,
    completedMilestones: progress.completedMilestones,
    totalMilestones: progress.totalMilestones,
    statusCounts: progress.statusCounts,
    milestones: rows.map((r) => shapeMilestone(r, { includeAmounts })),
  };

  if (includeAmounts) {
    response.contract = computeContractSummary({
      contractValue: project.contract_value,
      releasedAmount: project.released_amount,
      approvedAmount: progress.approvedAmount,
      allocatedAmount: progress.allocatedAmount,
    });
  }

  return response;
}
