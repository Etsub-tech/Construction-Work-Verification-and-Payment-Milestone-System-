// Unit tests for Member 5 pure business rules (no database required).
// Run: node --test tests/milestones.rules.test.js
import test from "node:test";
import assert from "node:assert/strict";
import {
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
} from "../src/services/milestoneRules.js";

test("normalizeMilestoneStatus accepts lowercase and uppercase status values", () => {
  assert.equal(normalizeMilestoneStatus("NOT_STARTED"), "not_started");
  assert.equal(normalizeMilestoneStatus("in_progress"), "in_progress");
  assert.equal(normalizeMilestoneStatus("PENDING_REVIEW"), "pending_review");
  assert.equal(normalizeMilestoneStatus("APPROVED"), "approved");
  assert.equal(normalizeMilestoneStatus("rejected"), "rejected");
  assert.equal(normalizeMilestoneStatus("paid"), null);
});

test("contractCapCheck enforces exact cents and blocks exceeding contract value", () => {
  const ok = contractCapCheck({ contractValue: "1000.00", otherAllocated: "400.10", candidateAmount: "599.90" });
  assert.equal(ok.ok, true);
  assert.equal(ok.allocatedAmount, 1000);
  assert.equal(ok.remainingAmount, 0);

  const over = contractCapCheck({ contractValue: "1000.00", otherAllocated: "400.10", candidateAmount: "599.91" });
  assert.equal(over.ok, false);
  assert.equal(over.remainingAmount, 599.9);
  assert.match(over.message, /599\.90/);
});

test("amountUpdateProblem locks agreed amount after first submission", () => {
  assert.equal(amountUpdateProblem({ agreed_amount_locked: 0, status: "not_started" }, "500.00"), null);
  assert.equal(amountUpdateProblem({ agreed_amount_locked: 0, status: "in_progress" }, "500.00"), null);
  assert.ok(amountUpdateProblem({ agreed_amount_locked: 1, status: "in_progress" }, "500.00"));
  assert.ok(amountUpdateProblem({ agreed_amount_locked: 1, status: "pending_review" }, "500.00"));
  assert.ok(amountUpdateProblem({ agreed_amount_locked: 1, status: "rejected" }, "500.00"));
  assert.ok(amountUpdateProblem({ agreed_amount_locked: 1, status: "approved" }, "500.00"));
  assert.equal(amountUpdateProblem({ agreed_amount_locked: 1, status: "rejected" }, undefined), null);
});

test("deleteMilestoneProblem protects milestones with history or locked status", () => {
  assert.equal(deleteMilestoneProblem({ agreed_amount_locked: 0, status: "not_started" }, false), null);
  assert.ok(deleteMilestoneProblem({ agreed_amount_locked: 1, status: "not_started" }, false));
  assert.ok(deleteMilestoneProblem({ agreed_amount_locked: 0, status: "in_progress" }, true));
  assert.ok(deleteMilestoneProblem({ agreed_amount_locked: 0, status: "pending_review" }, false));
  assert.ok(deleteMilestoneProblem({ agreed_amount_locked: 0, status: "approved" }, false));
});

test("canHeadChangeStatus blocks bypassing submission and inspection workflows", () => {
  assert.equal(canHeadChangeStatus("not_started", "in_progress"), true);
  assert.equal(canHeadChangeStatus("in_progress", "not_started"), true);
  assert.equal(canHeadChangeStatus("rejected", "in_progress"), true);
  assert.equal(canHeadChangeStatus("not_started", "approved"), false);
  assert.equal(canHeadChangeStatus("pending_review", "approved"), false);
  assert.equal(canHeadChangeStatus("pending_review", "rejected"), false);
  assert.equal(canHeadChangeStatus("approved", "in_progress"), false);
});

test("submissionStatusProblem prevents duplicate pending or approved submissions", () => {
  assert.equal(submissionStatusProblem("not_started"), null);
  assert.equal(submissionStatusProblem("in_progress"), null);
  assert.equal(submissionStatusProblem("rejected"), null);
  assert.ok(submissionStatusProblem("pending_review"));
  assert.ok(submissionStatusProblem("approved"));
});

test("submissionInputProblem requires note and at least one photo (video optional)", () => {
  assert.ok(submissionInputProblem({ note: "", evidenceMimes: ["image/jpeg"] }));
  assert.ok(submissionInputProblem({ note: "Done", evidenceMimes: [] }));
  assert.ok(submissionInputProblem({ note: "Done", evidenceMimes: ["video/mp4"] })); // video alone fails
  assert.ok(submissionInputProblem({ note: "Done", evidenceMimes: ["image/gif"] }));
  assert.equal(submissionInputProblem({ note: "Ready", evidenceMimes: ["image/jpeg"] }), null);
  assert.equal(submissionInputProblem({ note: "Ready", evidenceMimes: ["image/png", "video/mp4"] }), null);
});

test("inspectionStatusProblem allows only pending_review milestones", () => {
  assert.equal(inspectionStatusProblem("pending_review"), null);
  assert.ok(inspectionStatusProblem("not_started"));
  assert.ok(inspectionStatusProblem("in_progress"));
  assert.ok(inspectionStatusProblem("rejected"));
  assert.ok(inspectionStatusProblem("approved"));
});

test("inspectionInputProblem requires rejection reason and blocks self-approval", () => {
  assert.equal(
    inspectionInputProblem({ decision: "approved", rejectionReason: null, inspectorId: 10, submittedBy: 20 }),
    null
  );
  assert.ok(
    inspectionInputProblem({ decision: "approved", rejectionReason: null, inspectorId: 10, submittedBy: 10 })
  );
  assert.ok(
    inspectionInputProblem({ decision: "rejected", rejectionReason: "   ", inspectorId: 10, submittedBy: 20 })
  );
  assert.equal(
    inspectionInputProblem({ decision: "rejected", rejectionReason: "Rebar spacing wrong.", inspectorId: 10, submittedBy: 20 }),
    null
  );
});

test("computeMilestonePayableAmount allows payment only when approved", () => {
  assert.equal(computeMilestonePayableAmount({ status: "pending_review", agreed_amount: "1000.00" }, 0).isPayable, false);
  assert.equal(computeMilestonePayableAmount({ status: "pending_review", agreed_amount: "1000.00" }, 0).payableAmount, 0);
  assert.equal(computeMilestonePayableAmount({ status: "rejected", agreed_amount: "1000.00" }, 0).payableAmount, 0);

  const approved = computeMilestonePayableAmount({ status: "approved", agreed_amount: "1000.00" }, "350.25");
  assert.equal(approved.isPayable, true);
  assert.equal(approved.payableAmount, 649.75);
});

test("computeProjectProgress and computeContractSummary calculate accurately", () => {
  const milestones = [
    { status: "approved", agreed_amount: "1000.00" },
    { status: "approved", agreed_amount: "2000.00" },
    { status: "pending_review", agreed_amount: "1000.00" },
    { status: "rejected", agreed_amount: "1000.00" },
  ];
  const progress = computeProjectProgress(milestones, "10000.00");
  assert.equal(progress.progress, 50); // 2 of 4 milestones approved
  assert.equal(progress.financialProgress, 30); // 3000 / 10000
  assert.equal(progress.allocatedPercent, 50); // 5000 / 10000
  assert.equal(progress.completedMilestones, 2);
  assert.equal(progress.totalMilestones, 4);
  assert.equal(progress.statusCounts.pendingReview, 1);
  assert.equal(progress.statusCounts.rejected, 1);
  assert.equal(progress.approvedAmount, 3000);
  assert.equal(progress.unallocatedAmount, 5000);

  const summary = computeContractSummary({
    contractValue: "10000.00",
    releasedAmount: "1200.50",
    approvedAmount: progress.approvedAmount,
    allocatedAmount: progress.allocatedAmount,
  });
  assert.equal(summary.contractValue, 10000);
  assert.equal(summary.releasedAmount, 1200.5);
  assert.equal(summary.remainingAmount, 8799.5);
  assert.equal(summary.payableRemainingAmount, 1799.5);
  assert.equal(summary.unallocatedAmount, 5000);
});
