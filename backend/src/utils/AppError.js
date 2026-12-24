export class AppError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
export const badRequest = (m, extra) => new AppError(400, m, extra);
export const unauthorized = (m = "Please log in.") => new AppError(401, m);
export const forbidden = (m = "You are not allowed to do this.") => new AppError(403, m);
export const notFound = (m = "Not found.") => new AppError(404, m);
export const conflict = (m) => new AppError(409, m);
export const unprocessable = (m, extra) => new AppError(422, m, extra);
