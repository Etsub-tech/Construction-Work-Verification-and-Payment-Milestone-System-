// Pure milestone, inspection, rework, progress, and financial rules (testable without a database).
import { toCents, fromCents } from "../utils/money.js";

// Matches existing DB ENUM values in db/schema.sql:
// ENUM('not_started','in_progress','pending_review','approved','rejected')
export const MILESTONE_STATUSES = [
  "not_started",
  "in_progress",
  "pending_review",
  "approved",
  "rejected",
];

// External/uppercase status aliases sometimes referenced in documentation or UI payloads.
export const STATUS_LABELS = {
  not_started: "NOT_STARTED",
  in_progress: "IN_PROGRESS",
  pending_review: "PENDING_REVIEW",
  approved: "APPROVED",
  rejected: "REJECTED",
};

export const INSPECTION_DECISIONS = ["approved", "rejected"];
export const PHOTO_MIMES = ["image/jpeg", "image/png"];
export const VIDEO_MIMES = ["video/mp4", "video/webm"];
export const ALLOWED_EVIDENCE_MIMES = [...PHOTO_MIMES, ...VIDEO_MIMES];

/** Normalize either lowercase ('pending_review') or uppercase ('PENDING_REVIEW') status strings. */
export function normalizeMilestoneStatus(value) {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return MILESTONE_STATUSES.includes(normalized) ? normalized : null;
}

/** Allowed manual status transitions by Head Engineer (submission & inspection control review transitions). */
const HEAD_MANUAL_TRANSITIONS = {
  not_started: ["in_progress"],
  in_progress: ["not_started"],
  pending_review: [],
  approved: [],
  rejected: ["in_progress"],
};

export function canHeadChangeStatus(fromStatus, toStatus) {
  const allowed = HEAD_MANUAL_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

/** Which milestone statuses can be submitted by the assigned Supervisor. */
export function submissionStatusProblem(status) {
  if (status === "pending_review") return "This milestone is already pending review and cannot be submitted again.";
  if (status === "approved") return "This milestone is already approved and cannot be submitted again.";
  if (!["not_started", "in_progress", "rejected"].includes(status)) {
    return "This milestone cannot be submitted in its current status.";
  }
  return null;
}

/** Validate whether a milestone can be inspected. */
export function inspectionStatusProblem(status) {
  if (status === "approved") return "This milestone is already approved and its inspection decision is final.";
  if (status !== "pending_review") return "Only milestones pending review can be inspected.";
  return null;
}

/** Validate whether an agreed amount update is allowed (locked once first submitted). */
export function amountUpdateProblem(milestone, nextAmountStr) {
  if (nextAmountStr === undefined) return null;
  if (milestone.agreed_amount_locked || milestone.status === "pending_review" || milestone.status === "approved" || milestone.status === "rejected") {
    return "The agreed amount is locked after a milestone is first submitted and cannot be changed.";
  }
  return null;
}

/** Check whether deleting a milestone is allowed (only before any submissions/payments/inspections). */
export function deleteMilestoneProblem(milestone, hasHistory) {
  if (milestone.agreed_amount_locked || hasHistory) {
    return "Milestones with submission, inspection, or payment history cannot be deleted.";
  }
  if (milestone.status === "pending_review" || milestone.status === "approved") {
    return "Pending or approved milestones cannot be deleted.";
  }
  return null;
}

/** Check whether adding/updating a milestone amount stays within project contract_value (exact integer cents). */
export function contractCapCheck({ contractValue, otherAllocated, candidateAmount }) {
  const contractCents = toCents(contractValue);
  const otherCents = toCents(otherAllocated);
  const candidateCents = toCents(candidateAmount);

  if (candidateCents <= 0) {
    return { ok: false, message: "Agreed amount must be greater than zero.", remainingAmount: fromCents(Math.max(0, contractCents - otherCents)) };
  }

  const remainingCents = contractCents - otherCents;
  if (candidateCents > remainingCents) {
    return {
      ok: false,
      message: `Milestone amount exceeds the remaining contract value. Contract value: ${fromCents(contractCents).toFixed(2)}, already allocated: ${fromCents(otherCents).toFixed(2)}, remaining: ${fromCents(Math.max(0, remainingCents)).toFixed(2)}.`,
      contractValue: fromCents(contractCents),
      allocatedAmount: fromCents(otherCents),
      remainingAmount: fromCents(Math.max(0, remainingCents)),
    };
  }

  return {
    ok: true,
    contractValue: fromCents(contractCents),
    allocatedAmount: fromCents(otherCents + candidateCents),
    remainingAmount: fromCents(remainingCents - candidateCents),
  };
}

/** Validate submission note and attached evidence MIME types (note + at least 1 photo required). */
export function submissionInputProblem({ note, evidenceMimes = [] }) {
  if (typeof note !== "string" || note.trim().length === 0) {
    return "A submission note is required.";
  }
  if (note.trim().length > 5000) {
    return "Submission note must be at most 5000 characters.";
  }
  if (!Array.isArray(evidenceMimes) || evidenceMimes.length === 0) {
    return "At least one photo must be attached to submit a milestone.";
  }
  for (const mime of evidenceMimes) {
    if (!ALLOWED_EVIDENCE_MIMES.includes(mime)) {
      return "Only JPG/PNG photos and MP4/WebM videos are accepted as evidence.";
    }
  }
  const hasPhoto = evidenceMimes.some((m) => PHOTO_MIMES.includes(m));
  if (!hasPhoto) {
    return "At least one photo (JPG or PNG) is required. Video evidence is optional.";
  }
  return null;
}

/** Validate consultant inspection input (rejection requires a written reason; prevents self-approval). */
export function inspectionInputProblem({ decision, rejectionReason, inspectorId, submittedBy }) {
  if (!INSPECTION_DECISIONS.includes(decision)) {
    return "Decision must be approved or rejected.";
  }
  if (inspectorId && submittedBy && Number(inspectorId) === Number(submittedBy)) {
    return "You cannot inspect or approve your own milestone submission.";
  }
  if (decision === "rejected") {
    if (typeof rejectionReason !== "string" || rejectionReason.trim().length === 0) {
      return "A written rejection reason is required when rejecting a milestone.";
    }
    if (rejectionReason.trim().length > 2000) {
      return "Rejection reason must be at most 2000 characters.";
    }
  }
  return null;
}

/**
 * Calculate project progress from milestone statuses.
 * Formula: percentage of milestones with status = 'approved' (rounded to nearest integer, 0 if no milestones).
 * Also computes value-weighted progress based on approved milestone amounts vs total contract value.
 */
export function computeProjectProgress(milestones = [], contractValue = 0) {
  const counts = {
    total: milestones.length,
    not_started: 0,
    in_progress: 0,
    pending_review: 0,
    approved: 0,
    rejected: 0,
  };

  let allocatedCents = 0;
  let approvedCents = 0;
  for (const m of milestones) {
    if (m.status in counts) counts[m.status] += 1;
    const amt = toCents(m.agreed_amount ?? m.agreedAmount ?? 0);
    allocatedCents += amt;
    if (m.status === "approved") approvedCents += amt;
  }

  const contractCents = toCents(contractValue ?? 0);
  const progress = counts.total > 0 ? Math.round((counts.approved / counts.total) * 100) : 0;
  const allocatedPercent = contractCents > 0 ? Math.min(100, Math.round((allocatedCents / contractCents) * 100)) : 0;
  const financialProgress = contractCents > 0 ? Math.min(100, Math.round((approvedCents / contractCents) * 100)) : 0;

  return {
    progress,
    financialProgress,
    allocatedPercent,
    completedMilestones: counts.approved,
    totalMilestones: counts.total,
    statusCounts: {
      notStarted: counts.not_started,
      inProgress: counts.in_progress,
      pendingReview: counts.pending_review,
      approved: counts.approved,
      rejected: counts.rejected,
    },
    allocatedAmount: fromCents(allocatedCents),
    approvedAmount: fromCents(approvedCents),
    unallocatedAmount: fromCents(Math.max(0, contractCents - allocatedCents)),
  };
}

/** Calculate contract financial summary using exact integer cents. */
export function computeContractSummary({ contractValue, releasedAmount, approvedAmount = 0, allocatedAmount = 0 }) {
  const contractCents = toCents(contractValue ?? 0);
  const releasedCents = toCents(releasedAmount ?? 0);
  const approvedCents = toCents(approvedAmount ?? 0);
  const allocatedCents = toCents(allocatedAmount ?? 0);

  return {
    contractValue: fromCents(contractCents),
    allocatedAmount: fromCents(allocatedCents),
    approvedAmount: fromCents(approvedCents),
    releasedAmount: fromCents(releasedCents),
    remainingAmount: fromCents(Math.max(0, contractCents - releasedCents)),
    payableRemainingAmount: fromCents(Math.max(0, approvedCents - releasedCents)),
    unallocatedAmount: fromCents(Math.max(0, contractCents - allocatedCents)),
  };
}

/** Payable amount for a milestone: 0 unless status === 'approved'. */
export function computeMilestonePayableAmount(milestone, releasedAmount = 0) {
  const agreedCents = toCents(milestone.agreed_amount ?? milestone.agreedAmount ?? 0);
  const releasedCents = toCents(releasedAmount ?? 0);
  const isPayable = milestone.status === "approved";
  return {
    isPayable,
    agreedAmount: fromCents(agreedCents),
    releasedAmount: fromCents(releasedCents),
    payableAmount: isPayable ? fromCents(Math.max(0, agreedCents - releasedCents)) : 0,
  };
}
