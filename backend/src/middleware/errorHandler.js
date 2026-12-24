import { AppError } from "../utils/AppError.js";

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, `No such endpoint: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ success: false, message: err.message, ...err.extra });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, message: "The request body is not valid JSON." });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ success: false, message: "The file or request is too large." });
  }
  if (err.code === "ER_DUP_ENTRY") {
    return res.status(409).json({ success: false, message: "That record already exists." });
  }
  console.error(err);
  res.status(500).json({ success: false, message: "Something went wrong on the server. Please try again." });
}
