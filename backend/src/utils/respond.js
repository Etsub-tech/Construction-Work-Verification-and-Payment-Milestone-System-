// Every response has the same shape (NFR-12):
//   { success: true,  message: "...", data: ... }
//   { success: false, message: "...", errors?: { field: "..." } }
export const ok = (res, data = null, message = "Done.", status = 200) =>
  res.status(status).json({ success: true, message, data });

export const created = (res, data, message = "Created.") => ok(res, data, message, 201);

// Wrap async route handlers so thrown errors reach the error handler.
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// MySQL "2026-12-19 10:30:00" (UTC) -> ISO string
export const toIso = (s) => (s ? String(s).replace(" ", "T") + "Z" : null);
