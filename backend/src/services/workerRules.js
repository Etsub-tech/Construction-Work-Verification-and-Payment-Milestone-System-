
export const GENDERS = ["male", "female"];
export const WORKER_TYPES = ["daily_laborer", "one_time", "subcontract"];
export const VERIFICATION = ["pending", "verified", "rejected"];

// verification_status -> the label the frontend shows (mockData: "Verified", "Pending")
export const STATUS_LABEL = { pending: "Pending", verified: "Verified", rejected: "Rejected" };

const NATIONAL_ID_RE = /^[A-Z0-9/-]{4,30}$/;
// Ethiopian mobile (09.., 07.., +2519.., +2517..) or any international number
const PHONE_RE = /^(?:0[79]\d{8}|\+251[79]\d{8}|\+[1-9]\d{7,14})$/;

/** Today's date (YYYY-MM-DD) in Addis Ababa, so "today" is right after midnight local time. */
export function todayLocal(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Addis_Ababa" }).format(now);
}

/** "ET-0914723" style: upper-case, 4 to 30 letters, digits, "/" or "-". Returns { value } or { error }. */
export function checkNationalId(raw) {
  const v = String(raw).trim().toUpperCase();
  return NATIONAL_ID_RE.test(v) ? { value: v } : { error: 'National ID must be 4 to 30 letters, digits, "/" or "-".' };
}

/** Collapses extra spaces: "  Abebe   Kebede " -> "Abebe Kebede". */
export const cleanName = (raw) => String(raw).trim().replace(/\s+/g, " ");

/** Drops spaces, dashes and brackets, then checks the format. */
export function checkPhone(raw) {
  const v = String(raw).replace(/[\s\-()]/g, "");
  return PHONE_RE.test(v) ? { value: v } : { error: "Phone number is not valid, for example 0911234567 or +251911234567." };
}

/** Date of birth must be strictly in the past (WM-R5). Expects a valid YYYY-MM-DD. */
export function checkDateOfBirth(date, today = todayLocal()) {
  return date < today ? { value: date } : { error: "Date of birth must be in the past." };
}

/**
 * Apply the worker rules to the registration fields from validate().
 * Returns { value, errors } with value ready for the database (snake_case).
 */
export function registrationRules(v, today = todayLocal()) {
  const errors = {};
  const value = { full_name: cleanName(v.name) };
  const nid = checkNationalId(v.nationalId);
  if (nid.error) errors.nationalId = nid.error; else value.national_id = nid.value;
  if (v.phone !== undefined) {
    const p = checkPhone(v.phone);
    if (p.error) errors.phone = p.error; else value.phone = p.value;
  }
  if (v.dateOfBirth !== undefined) {
    const d = checkDateOfBirth(v.dateOfBirth, today);
    if (d.error) errors.dateOfBirth = d.error; else value.date_of_birth = d.value;
  }
  if (v.gender !== undefined) value.gender = v.gender;
  if (v.address !== undefined) value.address = v.address;
  if (v.trade !== undefined) value.trade = v.trade;
  if (v.workerType !== undefined) value.worker_type = v.workerType;
  return { value, errors };
}

// WM-R6: who may change which field.
export const EDITABLE = {
  supervisor: ["phone", "address", "trade"],
  head: ["nationalId", "name"],
};

/**
 * Edit rules: refuses fields the role may not change (never silently ignores them).
 * Returns { value, errors, forbiddenFields }.
 */
export function editRules(v, role) {
  const allowed = EDITABLE[role] || [];
  const forbiddenFields = Object.keys(v).filter((f) => !allowed.includes(f));
  const errors = {};
  const value = {};
  if (v.nationalId !== undefined && allowed.includes("nationalId")) {
    const r = checkNationalId(v.nationalId);
    if (r.error) errors.nationalId = r.error; else value.national_id = r.value;
  }
  if (v.name !== undefined && allowed.includes("name")) value.full_name = cleanName(v.name);
  if (v.phone !== undefined && allowed.includes("phone")) {
    const r = checkPhone(v.phone);
    if (r.error) errors.phone = r.error; else value.phone = r.value;
  }
  if (v.address !== undefined && allowed.includes("address")) value.address = v.address;
  if (v.trade !== undefined && allowed.includes("trade")) value.trade = v.trade;
  return { value, errors, forbiddenFields };
}

/** "Tesfaye Mekonnen" -> "TM" (avatar in WorkerRow.jsx). */
export function initials(name) {
  return String(name || "").trim().split(/\s+/).slice(0, 2).map((p) => p[0] || "").join("").toUpperCase();
}

/** Escape % and _ so a typed search is matched literally in LIKE. */
export const likeEscape = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);