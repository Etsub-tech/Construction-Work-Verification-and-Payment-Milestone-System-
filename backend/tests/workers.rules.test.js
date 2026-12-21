// Member 3: unit tests for worker input rules. No database needed.
// Run: node --test tests/workers.rules.test.js
import test from "node:test";
import assert from "node:assert/strict";
import {
  checkNationalId, checkPhone, checkDateOfBirth, registrationRules, editRules, initials, likeEscape, todayLocal,
} from "../src/services/workerRules.js";

const TODAY = "2026-12-21";

test("national ID is upper-cased and format-checked (WM-R1, BR-1)", () => {
  assert.equal(checkNationalId(" et-0914723 ").value, "ET-0914723");
  assert.ok(checkNationalId("ab").error);
  assert.ok(checkNationalId("ET 0914723").error);
});

test("Ethiopian and international phone numbers are accepted and cleaned (WM-R5)", () => {
  for (const p of ["0911234567", "0711 234 567", "+251911234567", "+251-711-234-567", "+447911123456"]) {
    const r = checkPhone(p);
    assert.equal(r.error, undefined, p);
    assert.doesNotMatch(r.value, /[\s-]/);
  }
  assert.ok(checkPhone("12345").error);
  assert.ok(checkPhone("0811234567").error);
});

test("date of birth must be before today (WM-R5)", () => {
  assert.ok(checkDateOfBirth(TODAY, TODAY).error);
  assert.ok(checkDateOfBirth("2030-01-01", TODAY).error);
  assert.equal(checkDateOfBirth("1995-04-12", TODAY).value, "1995-04-12");
});

test("registration maps fields to database columns", () => {
  const { value, errors } = registrationRules({
    nationalId: "e1", name: "  Abebe   Kebede ", phone: "0911 234 567", dateOfBirth: "1995-04-12",
    gender: "male", trade: "Mason", workerType: "daily_laborer",
  }, TODAY);
  assert.ok(errors.nationalId); // too short
  assert.equal(value.full_name, "Abebe Kebede");
  assert.equal(value.phone, "0911234567");
  assert.equal(value.worker_type, "daily_laborer");
});

test("registration with only required fields passes", () => {
  const { value, errors } = registrationRules({ nationalId: "ET-0914723", name: "Tesfaye Mekonnen" }, TODAY);
  assert.deepEqual(errors, {});
  assert.deepEqual(value, { full_name: "Tesfaye Mekonnen", national_id: "ET-0914723" });
});

test("supervisor may edit phone, address, trade but not name or ID (WM-R6)", () => {
  assert.deepEqual(editRules({ phone: "0911234567", trade: "Carpenter" }, "supervisor").forbiddenFields, []);
  assert.deepEqual(editRules({ name: "X Y", nationalId: "ET-1234" }, "supervisor").forbiddenFields, ["name", "nationalId"]);
});

test("head engineer may edit name and national ID only (WM-R6)", () => {
  const r = editRules({ name: " Almaz  Tesfaye ", nationalId: "et-9999" }, "head");
  assert.deepEqual(r.forbiddenFields, []);
  assert.deepEqual(r.value, { full_name: "Almaz Tesfaye", national_id: "ET-9999" });
  assert.deepEqual(editRules({ phone: "0911234567" }, "head").forbiddenFields, ["phone"]);
});

test("initials for the avatar", () => {
  assert.equal(initials("Tesfaye Mekonnen"), "TM");
  assert.equal(initials("rahel"), "R");
  assert.equal(initials("Bereket Kassahun Alemu"), "BK");
});

test("search text is matched literally", () => {
  assert.equal(likeEscape("50%_a"), "50\\%\\_a");
});

test("today is computed in Addis Ababa time", () => {
  // 22:30 UTC on 20 Dec is already 01:30 on 21 Dec in Addis Ababa
  assert.equal(todayLocal(new Date("2026-12-20T22:30:00Z")), "2026-12-21");
});