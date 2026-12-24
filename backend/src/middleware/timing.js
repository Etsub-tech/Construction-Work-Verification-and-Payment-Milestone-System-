// Adds an X-Response-Time header and warns about slow requests (NFR-12).
export function timing(req, res, next) {
  const start = process.hrtime.bigint();
  const originalEnd = res.end;
  res.end = function (...args) {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    if (!res.headersSent) res.setHeader("X-Response-Time", `${ms.toFixed(1)}ms`);
    if (ms > 1000) console.warn(`Slow request: ${req.method} ${req.originalUrl} took ${ms.toFixed(0)}ms`);
    return originalEnd.apply(this, args);
  };
  next();
}
