// Integration tests for Member 1. Needs MySQL running and `npm run db:init` + `npm run seed:head` done.
//   npm test
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { pool } from "../src/config/db.js";
import { checkEnv } from "../src/config/env.js";

checkEnv();
let server, base;
const run = Date.now();
const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, ...(await res.json()) };
};
const login = async (email, password) => (await call("POST", "/api/auth/login", { body: { email, password } }));

let head, projectId, otherProjectId, milestoneApproved, milestonePending;

before(async () => {
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
  head = (await login(process.env.SEED_HEAD_EMAIL || "head@abro.com", process.env.SEED_HEAD_PASSWORD || "Head12345")).data.token;
  projectId = (await pool.query("INSERT INTO projects (name, contract_value) VALUES (?, 5000000)", [`T-${run}`]))[0].insertId;
  otherProjectId = (await pool.query("INSERT INTO projects (name, contract_value) VALUES (?, 100)", [`T2-${run}`]))[0].insertId;
  milestoneApproved = (await pool.query("INSERT INTO milestones (project_id, name, agreed_amount, status) VALUES (?, 'Foundation', 1000.00, 'approved')", [projectId]))[0].insertId;
  milestonePending = (await pool.query("INSERT INTO milestones (project_id, name, agreed_amount, status) VALUES (?, 'Roof', 500.00, 'pending_review')", [projectId]))[0].insertId;
});
after(async () => { server.close(); await pool.end(); });

test("every route except login needs a token", async () => {
  assert.equal((await call("GET", "/api/accounts")).status, 401);
  assert.equal((await call("GET", "/api/activity")).status, 401);
  assert.equal((await call("GET", "/api/auth/me", { token: "garbage" })).status, 401);
});

test("login: wrong password, bad input", async () => {
  assert.equal((await login("head@abro.com", "nope-nope")).status, 401);
  const bad = await call("POST", "/api/auth/login", { body: { email: "not-an-email" } });
  assert.equal(bad.status, 400); assert.equal(bad.success, false); assert.ok(bad.message.length > 5);
});

let client, clientPw, supervisor, supPw;
test("head creates accounts; client needs a project; no duplicate email", async () => {
  const noProject = await call("POST", "/api/accounts", { token: head, body: { name: "C", email: `c${run}@x.com`, role: "client" } });
  assert.equal(noProject.status, 400);
  const sup = await call("POST", "/api/accounts", { token: head, body: { name: "Sup One", email: `s${run}@x.com`, role: "supervisor" } });
  assert.equal(sup.status, 201); supervisor = sup.data.account; supPw = sup.data.temporaryPassword;
  const cl = await call("POST", "/api/accounts", { token: head, body: { name: "Client One", email: `c${run}@x.com`, role: "client", projectId } });
  assert.equal(cl.status, 201); client = cl.data.account; clientPw = cl.data.temporaryPassword;
  assert.equal(client.projectId, projectId);
  assert.equal((await call("POST", "/api/accounts", { token: head, body: { name: "C", email: `c${run}@x.com`, role: "client", projectId } })).status, 409);
  assert.equal((await call("POST", "/api/accounts", { token: head, body: { name: "H", email: `h${run}@x.com`, role: "head" } })).status, 400);
  const [[row]] = await pool.query("SELECT password_hash FROM users WHERE id = ?", [client.id]);
  assert.match(row.password_hash, /^\$2[aby]\$/);       // bcrypt, not plain
});

let clientToken, supToken;
test("temporary password forces a change before anything else", async () => {
  const l = await login(`c${run}@x.com`, clientPw);
  assert.equal(l.status, 200); assert.equal(l.data.user.mustChangePassword, true);
  const blocked = await call("GET", "/api/client/milestones", { token: l.data.token });
  assert.equal(blocked.status, 403); assert.equal(blocked.code, "PASSWORD_CHANGE_REQUIRED");
  assert.equal((await call("POST", "/api/auth/change-password", { token: l.data.token, body: { currentPassword: clientPw, newPassword: "short" } })).status, 400);
  const ch = await call("POST", "/api/auth/change-password", { token: l.data.token, body: { currentPassword: clientPw, newPassword: "MyOwnPass1" } });
  assert.equal(ch.status, 200); clientToken = ch.data.token;
  assert.equal((await call("GET", "/api/client/milestones", { token: clientToken })).status, 200);
  assert.equal((await login(`c${run}@x.com`, clientPw)).status, 401);   // old password dead

  const s = await login(`s${run}@x.com`, supPw);
  supToken = (await call("POST", "/api/auth/change-password", { token: s.data.token, body: { currentPassword: supPw, newPassword: "SupPass123" } })).data.token;
});

test("roles are enforced by the server", async () => {
  assert.equal((await call("GET", "/api/accounts", { token: supToken })).status, 403);
  assert.equal((await call("GET", "/api/accounts", { token: clientToken })).status, 403);
  assert.equal((await call("GET", "/api/activity", { token: clientToken })).status, 403);
  assert.equal((await call("POST", "/api/client/payments", { token: head, body: {} })).status, 403);   // head cannot release
  assert.equal((await call("POST", "/api/client/payments", { token: supToken, body: {} })).status, 403);
});

const pay = (body, token = clientToken) => call("POST", "/api/client/payments", { token, body: { date: "2026-01-05", reference: "TX-1", ...body } });
test("client payment release rules", async () => {
  assert.equal((await pay({ milestoneId: milestonePending, amount: "100" })).status, 409);        // not approved
  const m = await pool.query("INSERT INTO milestones (project_id, name, agreed_amount, status) VALUES (?, 'Other', 50, 'approved')", [otherProjectId]);
  assert.equal((await pay({ milestoneId: m[0].insertId, amount: "10" })).status, 403);            // someone else's project
  assert.equal((await pay({ milestoneId: milestoneApproved, amount: "-5" })).status, 400);
  assert.equal((await pay({ milestoneId: milestoneApproved, amount: "10.555" })).status, 400);
  assert.equal((await pay({ milestoneId: milestoneApproved, amount: "10", date: "2999-01-01" })).status, 400);
  assert.equal((await pay({ milestoneId: milestoneApproved, amount: "10", reference: "" })).status, 400);

  const first = await pay({ milestoneId: milestoneApproved, amount: "400.10" });
  assert.equal(first.status, 201); assert.equal(first.data.releaseStatus, "partly_released"); assert.equal(first.data.remainingAmount, 599.9);
  const over = await pay({ milestoneId: milestoneApproved, amount: "599.91" });
  assert.equal(over.status, 422); assert.match(over.message, /remaining: 599\.90/);
  const rest = await pay({ milestoneId: milestoneApproved, amount: "599.90" });
  assert.equal(rest.status, 201); assert.equal(rest.data.releaseStatus, "fully_released");
  assert.equal((await pay({ milestoneId: milestoneApproved, amount: "0.01" })).status, 422);
});

test("simultaneous releases cannot exceed the agreed amount", async () => {
  const id = (await pool.query("INSERT INTO milestones (project_id, name, agreed_amount, status) VALUES (?, 'Race', 100, 'approved')", [projectId]))[0].insertId;
  const results = await Promise.all(Array.from({ length: 6 }, () => pay({ milestoneId: id, amount: "30" })));
  assert.equal(results.filter((r) => r.status === 201).length, 3);
  const [[{ t }]] = await pool.query("SELECT SUM(amount) AS t FROM client_payments WHERE milestone_id = ?", [id]);
  assert.equal(Number(t), 90);
});

test("release status visible to head and assigned supervisor only", async () => {
  const url = `/api/projects/${projectId}/milestone-releases`;
  assert.equal((await call("GET", url, { token: supToken })).status, 403);           // not assigned
  await pool.query("INSERT INTO project_supervisors (project_id, supervisor_id) VALUES (?, ?)", [projectId, supervisor.id]);
  const s = await call("GET", url, { token: supToken });
  assert.equal(s.status, 200);
  const found = s.data.find((x) => x.milestoneId === milestoneApproved);
  assert.equal(found.releaseStatus, "fully_released"); assert.equal(found.agreedAmount, undefined);   // status only
  const h = await call("GET", url, { token: head });
  assert.equal(h.data.find((x) => x.milestoneId === milestoneApproved).releasedAmount, 1000);
  assert.equal((await call("GET", `/api/projects/${otherProjectId}/milestone-releases`, { token: supToken })).status, 403);
  assert.equal((await call("GET", `/api/projects/${projectId}/client-payments`, { token: supToken })).status, 403);
  assert.equal((await call("GET", `/api/projects/${projectId}/client-payments`, { token: clientToken })).status, 200);
  assert.equal((await call("GET", `/api/projects/${otherProjectId}/client-payments`, { token: clientToken })).status, 403);
});

test("released payments can never be changed or deleted", async () => {
  await assert.rejects(pool.query("DELETE FROM client_payments WHERE milestone_id = ?", [milestoneApproved]), /cannot be deleted/);
  await assert.rejects(pool.query("UPDATE client_payments SET amount = 1 WHERE milestone_id = ?", [milestoneApproved]), /cannot be changed/);
  await assert.rejects(pool.query("DELETE FROM activity_log"), /cannot be deleted/);
});

test("activity log records releases and filters work", async () => {
  const all = await call("GET", `/api/activity?action=payment_released&userId=${client.id}`, { token: head });
  assert.equal(all.status, 200); assert.ok(all.data.total >= 3);
  assert.equal(all.data.items[0].userName, "Client One"); assert.ok(all.data.items.some((i) => i.details.milestone === "Foundation"));
  const today = new Date().toISOString().slice(0, 10);
  assert.ok((await call("GET", `/api/activity?from=${today}&to=${today}`, { token: head })).data.total >= 3);
  assert.equal((await call("GET", "/api/activity?from=2000-01-01&to=2000-01-02", { token: head })).data.total, 0);
  assert.equal((await call("GET", "/api/activity?from=garbage", { token: head })).status, 400);
  assert.ok((await call("GET", "/api/activity/actions", { token: head })).data.includes("account_created"));
});

test("disable blocks login and existing tokens at once; enable restores; reset gives new temp password", async () => {
  assert.equal((await call("PATCH", `/api/accounts/${client.id}/status`, { token: head, body: { active: false } })).status, 200);
  assert.equal((await login(`c${run}@x.com`, "MyOwnPass1")).status, 403);
  assert.equal((await call("GET", "/api/client/milestones", { token: clientToken })).status, 403);
  await call("PATCH", `/api/accounts/${client.id}/status`, { token: head, body: { active: true } });
  assert.equal((await login(`c${run}@x.com`, "MyOwnPass1")).status, 200);
  const edit = await call("PATCH", `/api/accounts/${client.id}`, { token: head, body: { name: "Client Renamed", projectId: otherProjectId } });
  assert.equal(edit.data.name, "Client Renamed"); assert.equal(edit.data.projectId, otherProjectId);
  const reset = await call("POST", `/api/accounts/${client.id}/reset-password`, { token: head });
  assert.equal(reset.status, 200); assert.equal((await login(`c${run}@x.com`, "MyOwnPass1")).status, 401);
  assert.equal((await login(`c${run}@x.com`, reset.data.temporaryPassword)).data.user.mustChangePassword, true);
  const list = await call("GET", `/api/accounts?role=client&q=c${run}`, { token: head });
  assert.equal(list.data.length, 1); assert.equal(list.data[0].passwordHash, undefined);
});
