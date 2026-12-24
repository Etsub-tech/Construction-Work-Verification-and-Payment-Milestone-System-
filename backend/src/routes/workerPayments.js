import { Router } from "express";
import { authorize } from "../middleware/auth.js";
import { validate, idParam } from "../middleware/validate.js";
import { ok, created, wrap } from "../utils/respond.js";

import {
  saveWorkerAllocation,
  createWorkerPaymentRequest,
  reviewWorkerPaymentRequest,
  recordWorkerPayment,
  correctWorkerPayment,
  getWorkerPaymentBalances,
} from "../services/workerPayments.js";

const router = Router();


// 1. HEAD ENGINEER: Allocate an approved milestone amount

router.post(
  "/worker-payments/allocations",
  authorize("worker-payments.allocations.manage"),
  validate({
    milestoneId: { type: "int", required: true, min: 1 },
    workerId: { type: "int", required: true, min: 1 },
    allocatedAmount: {
      type: "money",
      required: true,
      label: "Allocated amount",
    },
  }),
  wrap(async (req, res) => {
    const result = await saveWorkerAllocation(req.user, req.valid);
    created(res, result, "Worker allocation saved.");
  })
);


// 2. SUPERVISOR: Request payment for a worker

router.post(
  "/worker-payments/requests",
  authorize("worker-payments.requests.create"),
  validate({
    allocationId: { type: "int", required: true, min: 1 },
    requestedAmount: {
      type: "money",
      required: true,
      label: "Requested amount",
    },
    periodStart: {
      type: "date",
      required: true,
      label: "Period start",
    },
    periodEnd: {
      type: "date",
      required: true,
      label: "Period end",
    },
  }),
  wrap(async (req, res) => {
    const result = await createWorkerPaymentRequest(req.user, req.valid);
    created(res, result, "Worker payment request submitted.");
  })
);


// 3. HEAD ENGINEER: Approve or reject a payment request

router.patch(
  "/worker-payments/requests/:id/review",
  authorize("worker-payments.requests.review"),
  idParam("id"),
  validate({
    decision: {
      type: "enum",
      required: true,
      values: ["approved", "rejected"],
    },
    rejectionReason: {
      type: "string",
      required: false,
      max: 2000,
    },
  }),
  wrap(async (req, res) => {
    const result = await reviewWorkerPaymentRequest(req.user, {
      requestId: Number(req.params.id),
      ...req.valid,
    });

    ok(res, result, "Worker payment request reviewed.");
  })
);


// 4. SUPERVISOR: Record payment after approval

router.post(
  "/worker-payments/requests/:id/payments",
  authorize("worker-payments.record"),
  idParam("id"),
  validate({
    amount: {
      type: "money",
      required: true,
      label: "Payment amount",
    },
    paymentDate: {
      type: "date",
      required: true,
      notFuture: true,
      label: "Payment date",
    },
    paymentMethod: {
      type: "enum",
      required: true,
      values: ["cash", "bank", "mobile"],
    },
    referenceNumber: {
      type: "string",
      required: true,
      max: 120,
      label: "Reference number",
    },
  }),
  wrap(async (req, res) => {
    const result = await recordWorkerPayment(req.user, {
      requestId: Number(req.params.id),
      ...req.valid,
    });

    created(res, result, "Worker payment recorded.");
  })
);


// 5. SUPERVISOR: Correct a previously recorded payment
// Corrections are new records, never updates/deletions.

router.post(
  "/worker-payments/:paymentId/corrections",
  authorize("worker-payments.record"),
  idParam("paymentId"),
  validate({
    correctionAmount: {
      type: "string",
      required: true,
      max: 20,
      label: "Correction amount",
    },
    correctionReason: {
      type: "string",
      required: true,
      min: 3,
      max: 2000,
      label: "Correction reason",
    },
  }),
  wrap(async (req, res) => {
    const result = await correctWorkerPayment(req.user, {
      paymentId: Number(req.params.paymentId),
      ...req.valid,
    });

    created(res, result, "Payment correction recorded.");
  })
);


// 6. HEAD / SUPERVISOR / CLIENT: View payment balances

router.get(
  "/worker-payments/balances",
  authorize("worker-payments.view"),
  validate(
    {
      projectId: { type: "int", min: 1 },
      milestoneId: { type: "int", min: 1 },
      workerId: { type: "int", min: 1 },
    },
    "query"
  ),
  wrap(async (req, res) => {
    const result = await getWorkerPaymentBalances(req.user, req.valid);
    ok(res, result, "Worker payment balances retrieved.");
  })
);

export default router;