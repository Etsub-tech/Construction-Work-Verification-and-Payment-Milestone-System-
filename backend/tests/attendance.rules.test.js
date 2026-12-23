import test from "node:test";
import assert from "node:assert/strict";
import { recordsProblem } from "../src/services/attendanceRules.js";
import { fileProblem } from "../src/services/fileRules.js";

test("attendance records", () => {
  assert.equal(recordsProblem([{ workerId: 1, status: "present" }, { workerId: 2, status: "late" }]), null);
  assert.ok(recordsProblem([]));
  assert.ok(recordsProblem([{ workerId: 1, status: "sick" }]));
  assert.ok(recordsProblem([{ workerId: 1, status: "present" }, { workerId: 1, status: "absent" }]));
});

test("uploaded files", () => {
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
  assert.equal(fileProblem(jpg, "image/jpeg"), null);
  assert.ok(fileProblem(jpg, "image/png"));
  assert.ok(fileProblem(jpg, "image/gif"));
  assert.ok(fileProblem(Buffer.concat([jpg, Buffer.alloc(1024 * 1024)]), "image/jpeg"));
});
