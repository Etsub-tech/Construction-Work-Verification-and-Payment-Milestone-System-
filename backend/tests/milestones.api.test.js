// Integration tests for Member 5 (Milestones, Submissions, Evidence, Inspections, Rework, Notifications, Payments).
// Requires MySQL running with schema.sql + 003_workers.sql + 004_reports.sql + 005_attendance_photos.sql + 006_milestones_inspections_notifications.sql
// and `npm run seed:head` completed.
// Run: npm run test:milestones:api
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { pool } from "../src/config/db.js";
import { checkEnv } from "../src/config/env.js";
import { isMilestoneApproved } from "../src/services/milestoneCheck.js";

checkEnv();

let server, base;
const run = Date.now();
const today = new Date().toISOString().slice(0, 10);

const TINY_JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const TINY_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const TINY_MP4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);

async function call(method, path, { token, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, ...(await res.json()) };
}

async function uploadRaw(path, { token, buffer, mime }) {
  const res = await fetch(base + path, {
    method: "POST",
    headers: {
      "Content-Type": mime,
      Authorization: `Bearer ${token}`,
    },
    body: buffer,
  });
  return { status: res.status, ...(await res.json()) };
}

async function login(email, password) {
  return call("POST", "/api/auth/login", { body: { email, password } });
}

async function createAndActivateUser(headToken, payload, newPassword) {
  const created = await call("POST", "/api/accounts", { token: headToken, body: payload });
  assert.equal(created.status, 201, `Failed creating ${payload.role}: ${created.message}`);
  const tempLogin = await login(payload.email, created.data.temporaryPassword);
  const changed = await call("POST", "/api/auth/change-password", {
    token: tempLogin.data.token,
    body: { currentPassword: created.data.temporaryPassword, newPassword },
  });
  assert.equal(changed.status, 200);
  return { user: created.data.account, token: changed.data.token };
}

let headToken;
let projectId, otherProjectId;
let sup, otherSup, consultant, otherConsultant, client, otherClient;
let m1Id, m2Id;
let evPhoto1, evPhoto2, evVideo1;

before(async () => {
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
  headToken = (
    await login(process.env.SEED_HEAD_EMAIL || "head@abro.com", process.env.SEED_HEAD_PASSWORD || "Head12345")
  ).data.token;

  projectId = (
    await pool.query("INSERT INTO projects (name, contract_value, status) VALUES (?, 10000.00, 'ongoing')", [
      `M5-Project-${run}`,
    ])
  )[0].insertId;
  otherProjectId = (
    await pool.query("INSERT INTO projects (name, contract_value, status) VALUES (?, 5000.00, 'ongoing')", [
      `M5-Other-${run}`,
    ])
  )[0].insertId;

  sup = await createAndActivateUser(
    headToken,
    { name: "Sup Assigned", email: `m5-sup-${run}@x.com`, role: "supervisor" },
    "SupPass123!"
  );
  otherSup = await createAndActivateUser(
    headToken,
    { name: "Sup Other", email: `m5-sup2-${run}@x.com`, role: "supervisor" },
    "SupPass123!"
  );
  consultant = await createAndActivateUser(
    headToken,
    { name: "Consultant One", email: `m5-con-${run}@x.com`, role: "consultant" },
    "ConPass123!"
  );
  otherConsultant = await createAndActivateUser(
    headToken,
    { name: "Consultant Two", email: `m5-con2-${run}@x.com`, role: "consultant" },
    "ConPass123!"
  );
  client = await createAndActivateUser(
    headToken,
    { name: "Client One", email: `m5-cli-${run}@x.com`, role: "client", projectId },
    "CliPass123!"
  );
  otherClient = await createAndActivateUser(
    headToken,
    { name: "Client Two", email: `m5-cli2-${run}@x.com`, role: "client", projectId: otherProjectId },
    "CliPass123!"
  );

  await pool.query("UPDATE projects SET consultant_id = ?, client_id = ? WHERE id = ?", [
    consultant.user.id,
    client.user.id,
    projectId,
  ]);
  await pool.query("UPDATE projects SET consultant_id = ?, client_id = ? WHERE id = ?", [
    otherConsultant.user.id,
    otherClient.user.id,
    otherProjectId,
  ]);
  await pool.query("INSERT INTO project_supervisors (project_id, supervisor_id) VALUES (?, ?)", [
    projectId,
    sup.user.id,
  ]);
  await pool.query("INSERT INTO project_supervisors (project_id, supervisor_id) VALUES (?, ?)", [
    otherProjectId,
    otherSup.user.id,
  ]);
});

after(async () => {
  server.close();
  await pool.end();
});

test("1 & 4. Head Engineer creates valid milestones; unauthorized users cannot", async () => {
  const unauthSup = await call("POST", `/api/projects/${projectId}/milestones`, {
    token: sup.token,
    body: { name: "Blocked", agreedAmount: "100.00" },
  });
  assert.equal(unauthSup.status, 403);

  const unauthCon = await call("POST", `/api/projects/${projectId}/milestones`, {
    token: consultant.token,
    body: { name: "Blocked", agreedAmount: "100.00" },
  });
  assert.equal(unauthCon.status, 403);

  const unauthCli = await call("POST", `/api/projects/${projectId}/milestones`, {
    token: client.token,
    body: { name: "Blocked", agreedAmount: "100.00" },
  });
  assert.equal(unauthCli.status, 403);

  const m1 = await call("POST", `/api/projects/${projectId}/milestones`, {
    token: headToken,
    body: { name: "Foundation", description: "Excavation and footing", deadline: "2026-12-31", agreedAmount: "6000.00" },
  });
  assert.equal(m1.status, 201);
  m1Id = m1.data.id;
  assert.equal(m1.data.status, "not_started");
  assert.equal(m1.data.agreedAmount, 6000);
  assert.equal(m1.data.agreedAmountLocked, false);

  const m2 = await call("POST", `/api/projects/${projectId}/milestones`, {
    token: headToken,
    body: { name: "Superstructure", agreedAmount: "4000.00" },
  });
  assert.equal(m2.status, 201);
  m2Id = m2.data.id;
});

test("2. Milestone amount cannot exceed remaining contract value", async () => {
  const over = await call("POST", `/api/projects/${projectId}/milestones`, {
    token: headToken,
    body: { name: "Over Budget", agreedAmount: "0.01" },
  });
  assert.equal(over.status, 422);
  assert.equal(over.remainingAmount, 0);
});

test("5, 6, 7, 8 & 23. Submission validation, assignment checks, upload reuse, and notifications", async () => {
  // Upload evidence via Member 4's existing POST /api/photos endpoint
  const p1 = await uploadRaw(`/api/photos?projectId=${projectId}&milestoneId=${m1Id}&takenOn=${today}&description=Footing+photo+1`, {
    token: sup.token,
    buffer: TINY_JPG,
    mime: "image/jpeg",
  });
  assert.equal(p1.status, 201);
  evPhoto1 = p1.data.id;

  const v1 = await uploadRaw(`/api/photos?projectId=${projectId}&milestoneId=${m1Id}&takenOn=${today}&description=Walkthrough+video`, {
    token: sup.token,
    buffer: TINY_MP4,
    mime: "video/mp4",
  });
  assert.equal(v1.status, 201);
  evVideo1 = v1.data.id;

  // Unassigned supervisor cannot submit
  const wrongSup = await call("POST", `/api/milestones/${m1Id}/submissions`, {
    token: otherSup.token,
    body: { note: "Done", evidenceIds: [evPhoto1] },
  });
  assert.equal(wrongSup.status, 403);

  // Submission without note fails
  const noNote = await call("POST", `/api/milestones/${m1Id}/submissions`, {
    token: sup.token,
    body: { note: "   ", evidenceIds: [evPhoto1] },
  });
  assert.equal(noNote.status, 400);

  // Submission without photo (none or video-only) fails
  const noPhoto = await call("POST", `/api/milestones/${m1Id}/submissions`, {
    token: sup.token,
    body: { note: "Completed", evidenceIds: [] },
  });
  assert.equal(noPhoto.status, 400);

  const videoOnly = await call("POST", `/api/milestones/${m1Id}/submissions`, {
    token: sup.token,
    body: { note: "Completed", evidenceIds: [evVideo1] },
  });
  assert.equal(videoOnly.status, 400);

  // Assigned supervisor submits with note + photo + optional video
  const sub = await call("POST", `/api/milestones/${m1Id}/submissions`, {
    token: sup.token,
    body: { note: "Initial foundation pour complete.", evidenceIds: [evPhoto1, evVideo1] },
  });
  assert.equal(sub.status, 201);
  assert.equal(sub.data.milestoneStatus, "pending_review");
  assert.equal(sub.data.agreedAmountLocked, true);
  assert.equal(sub.data.submission.submissionNumber, 1);

  // Notifications generated for Consultant and Head Engineer
  const conNotifs = await call("GET", "/api/notifications?unreadOnly=true", { token: consultant.token });
  assert.equal(conNotifs.status, 200);
  assert.ok(conNotifs.data.items.some((n) => n.type === "milestone_submitted" && n.milestoneId === m1Id));

  const headNotifs = await call("GET", "/api/notifications?unreadOnly=true", { token: headToken });
  assert.equal(headNotifs.status, 200);
  assert.ok(headNotifs.data.items.some((n) => n.type === "milestone_submitted" && n.milestoneId === m1Id));

  // Mark notification read
  const targetId = conNotifs.data.items[0].id;
  const marked = await call("PATCH", `/api/notifications/${targetId}/read`, { token: consultant.token });
  assert.equal(marked.status, 200);
  assert.equal(marked.data.isRead, true);
});

test("3 & 9 & 19. Locked amount after submission; pending cannot be resubmitted or paid", async () => {
  const editAmount = await call("PATCH", `/api/milestones/${m1Id}`, {
    token: headToken,
    body: { agreedAmount: "5000.00" },
  });
  assert.equal(editAmount.status, 409);

  const resubmit = await call("POST", `/api/milestones/${m1Id}/submissions`, {
    token: sup.token,
    body: { note: "Duplicate submit", evidenceIds: [evPhoto1] },
  });
  assert.equal(resubmit.status, 409);

  assert.equal(await isMilestoneApproved(m1Id), false);
  const payPending = await call("POST", "/api/client/payments", {
    token: client.token,
    body: { milestoneId: m1Id, amount: "100.00", date: today, reference: "REF-PEND" },
  });
  assert.equal(payPending.status, 409);
});

test("12, 13, 14, 18 & 20. Inspection auth, rejection reason, self-approval, rework count, rejected not payable", async () => {
  // Unauthorized users cannot inspect
  assert.equal(
    (await call("POST", `/api/milestones/${m1Id}/inspect`, { token: sup.token, body: { decision: "approved" } })).status,
    403
  );
  assert.equal(
    (await call("POST", `/api/milestones/${m1Id}/inspect`, { token: headToken, body: { decision: "approved" } })).status,
    403
  );
  assert.equal(
    (await call("POST", `/api/milestones/${m1Id}/inspect`, { token: otherConsultant.token, body: { decision: "approved" } })).status,
    403
  );

  // Rejection without reason fails
  const noReason = await call("POST", `/api/milestones/${m1Id}/inspect`, {
    token: consultant.token,
    body: { decision: "rejected", rejectionReason: "" },
  });
  assert.equal(noReason.status, 400);

  // Self-approval blocked (simulate by temporarily checking direct submission ownership guard)
  const selfSubId = (
    await pool.query(
      "INSERT INTO milestone_submissions (milestone_id, project_id, submission_number, note, is_resubmission, submitted_by) VALUES (?, ?, 99, 'Self test', 0, ?)",
      [m2Id, projectId, consultant.user.id]
    )
  )[0].insertId;
  await pool.query("UPDATE milestones SET status = 'pending_review', agreed_amount_locked = 1 WHERE id = ?", [m2Id]);
  const selfInspect = await call("POST", `/api/milestones/${m2Id}/inspect`, {
    token: consultant.token,
    body: { decision: "approved" },
  });
  assert.equal(selfInspect.status, 403);
  assert.ok(selfSubId > 0);

  // Consultant rejects m1 with reason and rework deadline
  const rej = await call("POST", `/api/milestones/${m1Id}/inspect`, {
    token: consultant.token,
    body: { decision: "rejected", rejectionReason: "Drainage trench slope needs correction.", reworkDeadline: "2026-12-30" },
  });
  assert.equal(rej.status, 201);
  assert.equal(rej.data.milestone.status, "rejected");
  assert.equal(rej.data.milestone.reworkCount, 1);
  assert.equal(rej.data.milestone.isPayable, false);

  // Rejected milestone is not payable
  assert.equal(await isMilestoneApproved(m1Id), false);
  const payRejected = await call("POST", "/api/client/payments", {
    token: client.token,
    body: { milestoneId: m1Id, amount: "100.00", date: today, reference: "REF-REJ" },
  });
  assert.equal(payRejected.status, 409);
});

test("10, 11, 15, 16, 17, 21 & 22. Resubmission preserves history, approval unlocks payment, immutable decision, status history", async () => {
  const p2 = await uploadRaw(`/api/photos?projectId=${projectId}&milestoneId=${m1Id}&takenOn=${today}&description=Rework+fixed+photo`, {
    token: sup.token,
    buffer: TINY_PNG,
    mime: "image/png",
  });
  assert.equal(p2.status, 201);
  evPhoto2 = p2.data.id;

  const resub = await call("POST", `/api/milestones/${m1Id}/submissions`, {
    token: sup.token,
    body: { note: "Fixed slope and re-compacted.", evidenceIds: [evPhoto2] },
  });
  assert.equal(resub.status, 201);
  assert.equal(resub.data.submission.submissionNumber, 2);
  assert.equal(resub.data.submission.isResubmission, true);

  // Consultant approves resubmission
  const app = await call("POST", `/api/milestones/${m1Id}/inspect`, {
    token: consultant.token,
    body: { decision: "approved", comments: "Verified on site." },
  });
  assert.equal(app.status, 201);
  assert.equal(app.data.milestone.status, "approved");
  assert.equal(app.data.milestone.isPayable, true);

  // Approved milestone cannot be submitted or inspected again
  assert.equal(
    (await call("POST", `/api/milestones/${m1Id}/submissions`, { token: sup.token, body: { note: "Again", evidenceIds: [evPhoto2] } })).status,
    409
  );
  assert.equal(
    (await call("POST", `/api/milestones/${m1Id}/inspect`, { token: consultant.token, body: { decision: "rejected", rejectionReason: "Undo" } })).status,
    409
  );

  // Previous submissions, evidence, inspections, and status history are all preserved
  const detail = await call("GET", `/api/milestones/${m1Id}`, { token: headToken });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.submissions.length, 2);
  assert.equal(detail.data.inspections.length, 2);
  assert.equal(detail.data.reworkCount, 1);
  assert.ok(detail.data.statusHistory.length >= 4);

  // Approved milestone is payable via Member 1's shared helper & client payment route
  assert.equal(await isMilestoneApproved(m1Id), true);
  const payOk = await call("POST", "/api/client/payments", {
    token: client.token,
    body: { milestoneId: m1Id, amount: "2500.00", date: today, reference: "REF-APP-1" },
  });
  assert.equal(payOk.status, 201);
});

test("24 & 25. Client isolation and progress / financial summary calculations", async () => {
  const denied = await call("GET", `/api/projects/${otherProjectId}/progress`, { token: client.token });
  assert.equal(denied.status, 403);

  const deniedMs = await call("GET", `/api/projects/${otherProjectId}/milestones`, { token: client.token });
  assert.equal(deniedMs.status, 403);

  const own = await call("GET", `/api/client/project`, { token: client.token });
  assert.equal(own.status, 200);
  assert.equal(own.data.totalMilestones, 2);
  assert.equal(own.data.completedMilestones, 1);
  assert.equal(own.data.progress, 50);
  assert.equal(own.data.contract.contractValue, 10000);
  assert.equal(own.data.contract.releasedAmount, 2500);
  assert.equal(own.data.contract.remainingAmount, 7500);

  // Supervisor sees progress & statuses without financial contract amounts
  const supProgress = await call("GET", `/api/projects/${projectId}/progress`, { token: sup.token });
  assert.equal(supProgress.status, 200);
  assert.equal(supProgress.data.contract, undefined);
  assert.equal(supProgress.data.milestones[0].agreedAmount, undefined);
});
