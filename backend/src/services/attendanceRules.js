// Pure rules, testable without a database.
export const ATTENDANCE_STATUS = ["present", "absent", "late"];

/** Returns an error message, or null if the list of { workerId, status } is acceptable. */
export function recordsProblem(records) {
  if (!Array.isArray(records) || !records.length) return "Mark at least one worker.";
  if (records.length > 500) return "Too many records in one save.";
  const seen = new Set();
  for (const r of records) {
    if (!Number.isInteger(r?.workerId) || r.workerId < 1) return "Each record needs a valid workerId.";
    if (!ATTENDANCE_STATUS.includes(r.status)) return "Status must be present, absent or late.";
    if (seen.has(r.workerId)) return "A worker appears twice in the list.";
    seen.add(r.workerId);
  }
  return null;
}
