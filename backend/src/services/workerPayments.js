import { pool, withTransaction } from "../config/db.js";
import {
  badRequest,
  forbidden,
  notFound,
  conflict,
} from "../utils/AppError.js";
import { logActivity } from "./activityLog.js";
import { getMilestonePaymentEligibility } from "./milestoneCheck.js";
import { isSupervisorAssigned } from "./assignmentCheck.js";
import { countDaysWorked } from "./attendance.js";
import { toCents, fromCents } from "../utils/money.js";
import { ownProjects } from "./projectAccess.js";


// SHARED HELPERS


function requireRole(user, role) {
  if (user.role !== role) {
    throw forbidden("Your role is not allowed to perform this action.");
  }
}

function moneyCents(value, label = "Amount") {
  try {
    return toCents(value);
  } catch {
    throw badRequest(`${label} is invalid.`);
  }
}

// Unlike moneyCents(), this helper accepts negative values.
// It is used for payment corrections.
function signedMoneyCents(value, label = "Amount") {
  const s = String(value).trim();

  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) {
    throw badRequest(`${label} is invalid.`);
  }

  const negative = s.startsWith("-");
  const unsigned = negative ? s.slice(1) : s;

  try {
    const cents = toCents(unsigned);
    return negative ? -cents : cents;
  } catch {
    throw badRequest(`${label} is invalid.`);
  }
}


// 1. WORKER MILESTONE ALLOCATIONS
// PAY-01


/**
 * Create or update the amount allocated to a worker for a milestone.
 *
 * Only the Head Engineer can manage allocations.
 * Total allocations cannot exceed the milestone's agreed amount.
 */
export async function saveWorkerAllocation(
  user,
  { milestoneId, workerId, allocatedAmount }
) {
  requireRole(user, "head");

  const amountCents = moneyCents(allocatedAmount, "Allocated amount");

  if (amountCents <= 0) {
    throw badRequest("Allocated amount must be greater than zero.");
  }

  return withTransaction(async (conn) => {
    const [milestones] = await conn.query(
      `SELECT id, project_id, agreed_amount
         FROM milestones
        WHERE id = ?
        FOR UPDATE`,
      [milestoneId]
    );

    if (!milestones.length) {
      throw notFound("Milestone not found.");
    }

    const milestone = milestones[0];

    const eligibility = await getMilestonePaymentEligibility(
      milestoneId,
      conn
    );

    if (!eligibility.payable) {
      throw conflict(
        "Workers can only receive allocations for an approved milestone."
      );
    }

    const [assignments] = await conn.query(
      `SELECT pw.id
         FROM project_workers pw
         JOIN workers w ON w.id = pw.worker_id
        WHERE pw.worker_id = ?
          AND pw.project_id = ?
          AND pw.status = 'active'
          AND w.verification_status = 'verified'
        LIMIT 1`,
      [workerId, milestone.project_id]
    );

    if (!assignments.length) {
      throw conflict(
        "This worker must be verified and actively assigned to the milestone's project."
      );
    }

    const [existingRows] = await conn.query(
      `SELECT id, allocated_amount
         FROM worker_milestone_allocations
        WHERE milestone_id = ? AND worker_id = ?
        FOR UPDATE`,
      [milestoneId, workerId]
    );

    const existing = existingRows[0] ?? null;

    const [allocationTotals] = await conn.query(
      `SELECT COALESCE(SUM(allocated_amount), 0) AS total
         FROM worker_milestone_allocations
        WHERE milestone_id = ?
          AND worker_id <> ?`,
      [milestoneId, workerId]
    );

    const otherAllocationsCents = moneyCents(
      allocationTotals[0].total,
      "Existing allocations"
    );

    const agreedCents = moneyCents(
      milestone.agreed_amount,
      "Milestone agreed amount"
    );

    if (otherAllocationsCents + amountCents > agreedCents) {
      throw conflict(
        "Total worker allocations cannot exceed the milestone's agreed amount."
      );
    }

    if (existing) {
      const [[requestTotals]] = await conn.query(
        `SELECT COALESCE(SUM(requested_amount), 0) AS total
           FROM worker_payment_requests
          WHERE allocation_id = ?
            AND status = 'approved'`,
        [existing.id]
      );

      const approvedRequestsCents = moneyCents(
        requestTotals.total,
        "Approved requests"
      );

      if (amountCents < approvedRequestsCents) {
        throw conflict(
          "The allocation cannot be reduced below its approved payment requests."
        );
      }

      await conn.query(
        `UPDATE worker_milestone_allocations
            SET allocated_amount = ?,
                updated_by = ?
          WHERE id = ?`,
        [allocatedAmount, user.id, existing.id]
      );

      await logActivity(
        {
          userId: user.id,
          action: "worker_payment_allocation_updated",
          entityType: "worker_milestone_allocation",
          entityId: existing.id,
          details: {
            milestoneId,
            workerId,
            previousAmount: existing.allocated_amount,
            newAmount: allocatedAmount,
          },
        },
        conn
      );

      return {
        id: existing.id,
        milestoneId,
        workerId,
        allocatedAmount,
        updated: true,
      };
    }

    const [insert] = await conn.query(
      `INSERT INTO worker_milestone_allocations
         (milestone_id, worker_id, allocated_amount, allocated_by)
       VALUES (?, ?, ?, ?)`,
      [milestoneId, workerId, allocatedAmount, user.id]
    );

    await logActivity(
      {
        userId: user.id,
        action: "worker_payment_allocated",
        entityType: "worker_milestone_allocation",
        entityId: insert.insertId,
        details: {
          milestoneId,
          workerId,
          allocatedAmount,
        },
      },
      conn
    );

    return {
      id: insert.insertId,
      milestoneId,
      workerId,
      allocatedAmount,
      updated: false,
    };
  });
}


// 2. SUPERVISOR WORKER PAYMENT REQUESTS
// PAY-02, PAY-04


/**
 * A Supervisor requests payment for an allocated worker.
 * Attendance days are calculated from attendance records.
 */
export async function createWorkerPaymentRequest(
  user,
  {
    allocationId,
    requestedAmount,
    periodStart,
    periodEnd,
  }
) {
  requireRole(user, "supervisor");

  const amountCents = moneyCents(requestedAmount, "Requested amount");

  if (amountCents <= 0) {
    throw badRequest("Requested amount must be greater than zero.");
  }

  if (periodEnd < periodStart) {
    throw badRequest("The period end cannot be before the period start.");
  }

  return withTransaction(async (conn) => {
    const [allocations] = await conn.query(
      `SELECT
          a.id,
          a.allocated_amount,
          a.worker_id,
          a.milestone_id,
          m.project_id,
          m.status AS milestone_status
       FROM worker_milestone_allocations a
       JOIN milestones m ON m.id = a.milestone_id
       WHERE a.id = ?
       FOR UPDATE`,
      [allocationId]
    );

    if (!allocations.length) {
      throw notFound("Worker allocation not found.");
    }

    const allocation = allocations[0];

    const assigned = await isSupervisorAssigned(
      user.id,
      allocation.project_id,
      conn
    );

    if (!assigned) {
      throw forbidden(
        "You can only request payments for projects assigned to you."
      );
    }

    const eligibility = await getMilestonePaymentEligibility(
      allocation.milestone_id,
      conn
    );

    if (!eligibility.payable) {
      throw conflict(
        "Payment requests are allowed only for approved milestones."
      );
    }

    const [assignments] = await conn.query(
      `SELECT id
         FROM project_workers
        WHERE worker_id = ?
          AND project_id = ?
          AND start_date <= ?
          AND (end_date IS NULL OR end_date >= ?)
        LIMIT 1`,
      [
        allocation.worker_id,
        allocation.project_id,
        periodEnd,
        periodStart,
      ]
    );

    if (!assignments.length) {
      throw conflict(
        "The worker was not assigned to this project during the requested period."
      );
    }

    const attendanceDays = await countDaysWorked(
      allocation.worker_id,
      allocation.project_id,
      periodStart,
      periodEnd,
      conn
    );

    if (
      amountCents >
      moneyCents(allocation.allocated_amount, "Worker allocation")
    ) {
      throw conflict(
        "Requested amount cannot exceed the worker's allocated amount."
      );
    }

    const [insert] = await conn.query(
      `INSERT INTO worker_payment_requests (
          allocation_id,
          requested_amount,
          period_start,
          period_end,
          attendance_days,
          requested_by
       )
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        allocationId,
        requestedAmount,
        periodStart,
        periodEnd,
        attendanceDays,
        user.id,
      ]
    );

    await logActivity(
      {
        userId: user.id,
        action: "worker_payment_requested",
        entityType: "worker_payment_request",
        entityId: insert.insertId,
        details: {
          allocationId,
          requestedAmount,
          periodStart,
          periodEnd,
          attendanceDays,
        },
      },
      conn
    );

    return {
      id: insert.insertId,
      allocationId,
      requestedAmount,
      periodStart,
      periodEnd,
      attendanceDays,
      status: "pending",
    };
  });
}


// 3. HEAD ENGINEER APPROVAL AND REJECTION
// PAY-03, PAY-07


/**
 * Head Engineer approves or rejects a Supervisor's payment request.
 */
export async function reviewWorkerPaymentRequest(
  user,
  { requestId, decision, rejectionReason = null }
) {
  requireRole(user, "head");

  if (!["approved", "rejected"].includes(decision)) {
    throw badRequest("Decision must be approved or rejected.");
  }

  if (
    decision === "rejected" &&
    (!rejectionReason || !rejectionReason.trim())
  ) {
    throw badRequest("A rejection reason is required.");
  }

  if (rejectionReason && rejectionReason.length > 2000) {
    throw badRequest("Rejection reason cannot exceed 2000 characters.");
  }

  return withTransaction(async (conn) => {
    const [requests] = await conn.query(
      `SELECT
          r.id,
          r.allocation_id,
          r.requested_amount,
          r.requested_by,
          r.status,
          a.allocated_amount,
          a.milestone_id
       FROM worker_payment_requests r
       JOIN worker_milestone_allocations a
         ON a.id = r.allocation_id
       WHERE r.id = ?
       FOR UPDATE`,
      [requestId]
    );

    if (!requests.length) {
      throw notFound("Worker payment request not found.");
    }

    const request = requests[0];

    if (request.status !== "pending") {
      throw conflict("This payment request has already been reviewed.");
    }

    if (Number(request.requested_by) === Number(user.id)) {
      throw forbidden(
        "You cannot review a payment request that you created."
      );
    }

    const [allocations] = await conn.query(
      `SELECT id, allocated_amount
         FROM worker_milestone_allocations
        WHERE id = ?
        FOR UPDATE`,
      [request.allocation_id]
    );

    if (!allocations.length) {
      throw notFound("Worker allocation not found.");
    }

    if (decision === "approved") {
      const eligibility = await getMilestonePaymentEligibility(
        request.milestone_id,
        conn
      );

      if (!eligibility.payable) {
        throw conflict(
          "This payment request cannot be approved because its milestone is not approved."
        );
      }

      const [[totals]] = await conn.query(
        `SELECT COALESCE(SUM(requested_amount), 0) AS total
           FROM worker_payment_requests
          WHERE allocation_id = ?
            AND status = 'approved'`,
        [request.allocation_id]
      );

      const alreadyApprovedCents = moneyCents(
        totals.total,
        "Previously approved requests"
      );

      const requestedCents = moneyCents(
        request.requested_amount,
        "Requested amount"
      );

      const allocatedCents = moneyCents(
        allocations[0].allocated_amount,
        "Worker allocation"
      );

      if (alreadyApprovedCents + requestedCents > allocatedCents) {
        throw conflict(
          "Approving this request would exceed the worker's allocated amount."
        );
      }
    }

    const reason =
      decision === "rejected" ? rejectionReason.trim() : null;

    await conn.query(
      `UPDATE worker_payment_requests
          SET status = ?,
              reviewed_by = ?,
              reviewed_at = CURRENT_TIMESTAMP,
              rejection_reason = ?
        WHERE id = ?`,
      [decision, user.id, reason, requestId]
    );

    await logActivity(
      {
        userId: user.id,
        action:
          decision === "approved"
            ? "worker_payment_approved"
            : "worker_payment_rejected",
        entityType: "worker_payment_request",
        entityId: requestId,
        details: {
          allocationId: request.allocation_id,
          requestedAmount: request.requested_amount,
          decision,
          rejectionReason: reason,
        },
      },
      conn
    );

    return {
      id: requestId,
      allocationId: request.allocation_id,
      requestedAmount: request.requested_amount,
      status: decision,
      reviewedBy: user.id,
      rejectionReason: reason,
    };
  });
}


// 4. RECORD WORKER PAYMENTS
// PAY-05, PAY-06, PAY-08, PAY-09


/**
 * Record an actual payment for an approved worker payment request.
 * The system records payment information only. It does not transfer money.
 */
export async function recordWorkerPayment(
  user,
  {
    requestId,
    amount,
    paymentDate,
    paymentMethod,
    referenceNumber,
  }
) {
  requireRole(user, "supervisor");

  const amountCents = moneyCents(amount, "Payment amount");

  if (amountCents <= 0) {
    throw badRequest("Payment amount must be greater than zero.");
  }

  if (!paymentDate) {
    throw badRequest("Payment date is required.");
  }

  if (!["cash", "bank", "mobile"].includes(paymentMethod)) {
    throw badRequest("Payment method must be cash, bank, or mobile.");
  }

  if (!referenceNumber || !referenceNumber.trim()) {
    throw badRequest("Payment reference number is required.");
  }

  if (referenceNumber.length > 120) {
    throw badRequest("Reference number cannot exceed 120 characters.");
  }

  return withTransaction(async (conn) => {
    const [requests] = await conn.query(
      `SELECT
          r.id,
          r.allocation_id,
          r.requested_amount,
          r.status,
          a.worker_id,
          a.allocated_amount,
          a.milestone_id,
          m.project_id
       FROM worker_payment_requests r
       JOIN worker_milestone_allocations a
         ON a.id = r.allocation_id
       JOIN milestones m
         ON m.id = a.milestone_id
       WHERE r.id = ?
       FOR UPDATE`,
      [requestId]
    );

    if (!requests.length) {
      throw notFound("Worker payment request not found.");
    }

    const request = requests[0];

    if (request.status !== "approved") {
      throw conflict(
        "Payments can only be recorded for approved requests."
      );
    }

    const assigned = await isSupervisorAssigned(
      user.id,
      request.project_id,
      conn
    );

    if (!assigned) {
      throw forbidden(
        "You can only record payments for projects assigned to you."
      );
    }

    const eligibility = await getMilestonePaymentEligibility(
      request.milestone_id,
      conn
    );

    if (!eligibility.payable) {
      throw conflict(
        "Payments can only be recorded for approved milestones."
      );
    }

    const [allocations] = await conn.query(
      `SELECT id, allocated_amount
         FROM worker_milestone_allocations
        WHERE id = ?
        FOR UPDATE`,
      [request.allocation_id]
    );

    if (!allocations.length) {
      throw notFound("Worker allocation not found.");
    }

    const [[requestPayments]] = await conn.query(
      `SELECT COALESCE(SUM(amount), 0) AS total
         FROM worker_payments
        WHERE request_id = ?`,
      [requestId]
    );

    const paidForRequestCents = moneyCents(
      requestPayments.total,
      "Previously recorded payments"
    );

    const approvedAmountCents = moneyCents(
      request.requested_amount,
      "Approved request amount"
    );

    if (paidForRequestCents + amountCents > approvedAmountCents) {
      throw conflict(
        "Payment would exceed the approved request amount."
      );
    }

    const [[allocationPayments]] = await conn.query(
      `SELECT COALESCE(SUM(wp.amount), 0) AS total
         FROM worker_payments wp
         JOIN worker_payment_requests wpr
           ON wpr.id = wp.request_id
        WHERE wpr.allocation_id = ?
          AND wpr.status = 'approved'`,
      [request.allocation_id]
    );

    const allocationPaidCents = moneyCents(
      allocationPayments.total,
      "Allocation payments"
    );

    const allocatedCents = moneyCents(
      allocations[0].allocated_amount,
      "Worker allocation"
    );

    if (allocationPaidCents + amountCents > allocatedCents) {
      throw conflict(
        "Payment would exceed the worker's allocated amount."
      );
    }

    const [insert] = await conn.query(
      `INSERT INTO worker_payments (
          request_id,
          entry_type,
          amount,
          payment_date,
          payment_method,
          reference_number,
          recorded_by
       )
       VALUES (?, 'payment', ?, ?, ?, ?, ?)`,
      [
        requestId,
        amount,
        paymentDate,
        paymentMethod,
        referenceNumber.trim(),
        user.id,
      ]
    );

    const totalPaidCents = paidForRequestCents + amountCents;

    let paymentStatus = "unpaid";

    if (totalPaidCents >= approvedAmountCents) {
      paymentStatus = "fully_paid";
    } else if (totalPaidCents > 0) {
      paymentStatus = "partially_paid";
    }

    await logActivity(
      {
        userId: user.id,
        action: "worker_payment_paid",
        entityType: "worker_payment",
        entityId: insert.insertId,
        details: {
          requestId,
          amount,
          paymentDate,
          paymentMethod,
          referenceNumber: referenceNumber.trim(),
          totalPaid: fromCents(totalPaidCents),
          paymentStatus,
        },
      },
      conn
    );

    return {
      id: insert.insertId,
      requestId,
      amount,
      paymentDate,
      paymentMethod,
      referenceNumber: referenceNumber.trim(),
      totalPaid: fromCents(totalPaidCents),
      approvedAmount: request.requested_amount,
      paymentStatus,
    };
  });
}


// 5. WORKER PAYMENT CORRECTIONS
// PAY-10


/**
 * Correct an existing payment by adding a new signed entry.
 * Original payment records are never updated or deleted.
 *
 * Positive correction: increases the recorded total.
 * Negative correction: decreases the recorded total.
 */
export async function correctWorkerPayment(
  user,
  {
    paymentId,
    correctionAmount,
    correctionReason,
  }
) {
  requireRole(user, "supervisor");

  // IMPORTANT: signedMoneyCents allows negative corrections.
  const correctionCents = signedMoneyCents(
    correctionAmount,
    "Correction amount"
  );

  if (correctionCents === 0) {
    throw badRequest("Correction amount cannot be zero.");
  }

  if (!correctionReason || !correctionReason.trim()) {
    throw badRequest("A correction reason is required.");
  }

  if (correctionReason.length > 2000) {
    throw badRequest("Correction reason cannot exceed 2000 characters.");
  }

  return withTransaction(async (conn) => {
    const [payments] = await conn.query(
      `SELECT
          wp.id,
          wp.request_id,
          wp.entry_type,
          wp.amount,
          r.status,
          r.requested_amount,
          a.id AS allocation_id,
          a.allocated_amount,
          m.id AS milestone_id,
          m.project_id
       FROM worker_payments wp
       JOIN worker_payment_requests r ON r.id = wp.request_id
       JOIN worker_milestone_allocations a ON a.id = r.allocation_id
       JOIN milestones m ON m.id = a.milestone_id
       WHERE wp.id = ?
       FOR UPDATE`,
      [paymentId]
    );

    if (!payments.length) {
      throw notFound("Payment record not found.");
    }

    const original = payments[0];

    if (original.entry_type !== "payment") {
      throw badRequest(
        "A correction entry cannot be corrected directly. Reference the original payment instead."
      );
    }

    if (original.status !== "approved") {
      throw conflict("The payment request is no longer approved.");
    }

    const assigned = await isSupervisorAssigned(
      user.id,
      original.project_id,
      conn
    );

    if (!assigned) {
      throw forbidden(
        "You can only correct payments for projects assigned to you."
      );
    }

    await conn.query(
      `SELECT id
         FROM worker_milestone_allocations
        WHERE id = ?
        FOR UPDATE`,
      [original.allocation_id]
    );

    const [[requestTotals]] = await conn.query(
      `SELECT COALESCE(SUM(amount), 0) AS total
         FROM worker_payments
        WHERE request_id = ?`,
      [original.request_id]
    );

    const currentRequestPaid = moneyCents(
      requestTotals.total,
      "Current request payment total"
    );

    const newRequestPaid = currentRequestPaid + correctionCents;

    const approvedRequest = moneyCents(
      original.requested_amount,
      "Approved request amount"
    );

    if (newRequestPaid < 0 || newRequestPaid > approvedRequest) {
      throw conflict(
        "This correction would make the request payment balance invalid."
      );
    }

    const [[allocationTotals]] = await conn.query(
      `SELECT COALESCE(SUM(wp.amount), 0) AS total
         FROM worker_payments wp
         JOIN worker_payment_requests r ON r.id = wp.request_id
        WHERE r.allocation_id = ?
          AND r.status = 'approved'`,
      [original.allocation_id]
    );

    const currentAllocationPaid = moneyCents(
      allocationTotals.total,
      "Current allocation payment total"
    );

    const newAllocationPaid =
      currentAllocationPaid + correctionCents;

    const allocationAmount = moneyCents(
      original.allocated_amount,
      "Worker allocation"
    );

    if (
      newAllocationPaid < 0 ||
      newAllocationPaid > allocationAmount
    ) {
      throw conflict(
        "This correction would make the worker allocation balance invalid."
      );
    }

    const [insert] = await conn.query(
      `INSERT INTO worker_payments (
          request_id,
          entry_type,
          amount,
          correction_of_payment_id,
          correction_reason,
          recorded_by
       )
       VALUES (?, 'correction', ?, ?, ?, ?)`,
      [
        original.request_id,
        correctionAmount,
        paymentId,
        correctionReason.trim(),
        user.id,
      ]
    );

    await logActivity(
      {
        userId: user.id,
        action: "worker_payment_corrected",
        entityType: "worker_payment",
        entityId: insert.insertId,
        details: {
          originalPaymentId: paymentId,
          requestId: original.request_id,
          correctionAmount,
          correctionReason: correctionReason.trim(),
          previousNetPaid: fromCents(currentRequestPaid),
          newNetPaid: fromCents(newRequestPaid),
        },
      },
      conn
    );

    return {
      id: insert.insertId,
      originalPaymentId: paymentId,
      requestId: original.request_id,
      correctionAmount,
      correctionReason: correctionReason.trim(),
      totalPaid: fromCents(newRequestPaid),
      approvedAmount: original.requested_amount,
    };
  });
}


// 6. WORKER PAYMENT BALANCES
// BAL-01, BAL-02, BAL-03, BAL-04


/**
 * Retrieve worker payment balances.
 *
 * Head Engineer: all projects.
 * Supervisor: assigned projects.
 * Client: own project only.
 * Consultant: denied.
 */
export async function getWorkerPaymentBalances(
  user,
  { projectId = null, milestoneId = null, workerId = null } = {}
) {
  if (user.role === "consultant") {
    throw forbidden(
      "Consultants are not allowed to view payment information."
    );
  }

  if (!["head", "supervisor", "client"].includes(user.role)) {
    throw forbidden("Your role cannot view payment balances.");
  }

  const projectAccess = ownProjects(user);

  const conditions = [projectAccess.sql];
  const params = [...projectAccess.args];

  if (projectId) {
    conditions.push("p.id = ?");
    params.push(projectId);
  }

  if (milestoneId) {
    conditions.push("m.id = ?");
    params.push(milestoneId);
  }

  if (workerId) {
    conditions.push("a.worker_id = ?");
    params.push(workerId);
  }

  const whereClause = conditions.join(" AND ");

  // Summary per milestone.
  const [milestoneRows] = await pool.query(
    `SELECT
        p.id AS project_id,
        p.name AS project_name,
        m.id AS milestone_id,
        m.name AS milestone_name,
        m.agreed_amount,
        m.status AS milestone_status,

        COALESCE((
          SELECT SUM(cp.amount)
          FROM client_payments cp
          WHERE cp.milestone_id = m.id
        ), 0) AS client_released,

        COALESCE((
          SELECT SUM(r.requested_amount)
          FROM worker_payment_requests r
          JOIN worker_milestone_allocations wa
            ON wa.id = r.allocation_id
          WHERE wa.milestone_id = m.id
            AND r.status = 'approved'
        ), 0) AS worker_payments_approved,

        COALESCE((
          SELECT SUM(wp.amount)
          FROM worker_payments wp
          JOIN worker_payment_requests r
            ON r.id = wp.request_id
          JOIN worker_milestone_allocations wa
            ON wa.id = r.allocation_id
          WHERE wa.milestone_id = m.id
            AND r.status = 'approved'
        ), 0) AS worker_payments_paid

     FROM projects p
     JOIN milestones m ON m.project_id = p.id
     LEFT JOIN worker_milestone_allocations a
       ON a.milestone_id = m.id
     WHERE ${whereClause}
     GROUP BY
       p.id, p.name,
       m.id, m.name,
       m.agreed_amount, m.status
     ORDER BY p.id, m.id`,
    params
  );

  const milestones = milestoneRows.map((row) => {
    const agreed = moneyCents(row.agreed_amount);
    const released = moneyCents(row.client_released);
    const approved = moneyCents(row.worker_payments_approved);
    const paid = moneyCents(row.worker_payments_paid);

    return {
      projectId: row.project_id,
      projectName: row.project_name,
      milestoneId: row.milestone_id,
      milestoneName: row.milestone_name,
      milestoneStatus: row.milestone_status,
      agreedAmount: row.agreed_amount,
      clientReleased: row.client_released,
      workerPaymentsApproved: row.worker_payments_approved,
      workerPaymentsPaid: row.worker_payments_paid,
      outstandingToWorkers: fromCents(agreed - paid),
      clientReleaseBalance: fromCents(agreed - released),
      approvedButUnpaid: fromCents(approved - paid),
    };
  });

  // Clients receive milestone summaries only.
  if (user.role === "client") {
    return { milestones };
  }

  // Head Engineer and assigned Supervisors also receive
  // individual worker balances.
  const [workerRows] = await pool.query(
    `SELECT
        p.id AS project_id,
        p.name AS project_name,
        m.id AS milestone_id,
        m.name AS milestone_name,
        w.id AS worker_id,
        w.full_name AS worker_name,
        a.allocated_amount,

        COALESCE((
          SELECT SUM(r.requested_amount)
          FROM worker_payment_requests r
          WHERE r.allocation_id = a.id
            AND r.status = 'approved'
        ), 0) AS approved_amount,

        COALESCE((
          SELECT SUM(wp.amount)
          FROM worker_payments wp
          JOIN worker_payment_requests r
            ON r.id = wp.request_id
          WHERE r.allocation_id = a.id
            AND r.status = 'approved'
        ), 0) AS paid_amount

     FROM projects p
     JOIN milestones m ON m.project_id = p.id
     JOIN worker_milestone_allocations a
       ON a.milestone_id = m.id
     JOIN workers w ON w.id = a.worker_id
     WHERE ${whereClause}
     ORDER BY p.id, m.id, w.full_name`,
    params
  );

  const workers = workerRows.map((row) => {
    const allocated = moneyCents(row.allocated_amount);
    const approved = moneyCents(row.approved_amount);
    const paid = moneyCents(row.paid_amount);

    return {
      projectId: row.project_id,
      projectName: row.project_name,
      milestoneId: row.milestone_id,
      milestoneName: row.milestone_name,
      workerId: row.worker_id,
      workerName: row.worker_name,
      allocatedAmount: row.allocated_amount,
      approvedAmount: row.approved_amount,
      paidAmount: row.paid_amount,
      outstandingAmount: fromCents(allocated - paid),
      approvedButUnpaid: fromCents(approved - paid),
    };
  });

  return {
    milestones,
    workers,
  };
}
