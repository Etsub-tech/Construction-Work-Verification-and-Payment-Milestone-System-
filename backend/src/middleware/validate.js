import { AppError } from "../utils/AppError.js";

// Validation helper (NFR-15). Usage:
//   router.post("/x", validate({ name: { type: "string", required: true, max: 120 } }), handler)
// Clean values end up in req.valid. Bad or missing fields give 400 with a clear message.
//
// Field rules: type: string | email | int | money | date | enum
//   required, min/max (length for strings, value for int/money), values (enum), notFuture (date), label
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function check(field, rule, raw) {
  const label = rule.label || field;
  const empty = raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "");
  if (empty) return rule.required ? { error: `${label} is required.` } : { value: undefined };

  switch (rule.type || "string") {
    case "string": {
      if (typeof raw !== "string") return { error: `${label} must be text.` };
      const v = raw.trim();
      if (rule.min && v.length < rule.min) return { error: `${label} must be at least ${rule.min} characters.` };
      if (rule.max && v.length > rule.max) return { error: `${label} must be at most ${rule.max} characters.` };
      return { value: v };
    }
    case "email": {
      const v = String(raw).trim().toLowerCase();
      if (!EMAIL_RE.test(v) || v.length > 190) return { error: `${label} must be a valid email address.` };
      return { value: v };
    }
    case "int": {
      const n = Number(raw);
      if (!Number.isInteger(n)) return { error: `${label} must be a whole number.` };
      if (rule.min !== undefined && n < rule.min) return { error: `${label} must be at least ${rule.min}.` };
      if (rule.max !== undefined && n > rule.max) return { error: `${label} must be at most ${rule.max}.` };
      return { value: n };
    }
    case "money": {
      const s = String(raw).trim();
      if (!/^\d+(\.\d{1,2})?$/.test(s)) return { error: `${label} must be a positive amount with at most 2 decimals.` };
      if (Number(s) <= 0) return { error: `${label} must be greater than zero.` };
      if (Number(s) > 999999999999) return { error: `${label} is too large.` };
      return { value: s };
    }
    case "date": {
      const s = String(raw).trim();
      const d = new Date(`${s}T00:00:00Z`);
      if (!DATE_RE.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s)
        return { error: `${label} must be a real date in YYYY-MM-DD format.` };
      if (rule.notFuture && s > new Date().toISOString().slice(0, 10)) return { error: `${label} cannot be in the future.` };
      return { value: s };
    }
    case "enum": {
      if (!rule.values.includes(raw)) return { error: `${label} must be one of: ${rule.values.join(", ")}.` };
      return { value: raw };
    }
    default:
      throw new Error(`Unknown validation type ${rule.type}`);
  }
}

export function validate(schema, source = "body") {
  return (req, _res, next) => {
    const input = req[source] || {};
    const errors = {}, valid = {};
    for (const [field, rule] of Object.entries(schema)) {
      const { value, error } = check(field, rule, input[field]);
      if (error) errors[field] = error;
      else if (value !== undefined) valid[field] = value;
    }
    const messages = Object.values(errors);
    if (messages.length) {
      return next(new AppError(400, messages.length === 1 ? messages[0] : `Please fix ${messages.length} fields: ${messages.join(" ")}`, { errors }));
    }
    req.valid = valid;
    next();
  };
}

// For ids in the URL, e.g. /accounts/:id
export const idParam = (name = "id") => validate({ [name]: { type: "int", required: true, min: 1 } }, "params");
