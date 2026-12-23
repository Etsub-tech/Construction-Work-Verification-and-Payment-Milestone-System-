// What may be uploaded. The file's first bytes are checked, not just the declared type.
export const TYPES = {
  "image/jpeg": { ext: "jpg", max: 1024 * 1024, is: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/png": { ext: "png", max: 1024 * 1024, is: (b) => b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" },
  "video/mp4": { ext: "mp4", max: 20 * 1024 * 1024, is: (b) => b.subarray(4, 8).toString() === "ftyp" },
  "video/webm": { ext: "webm", max: 20 * 1024 * 1024, is: (b) => b.subarray(0, 4).toString("hex") === "1a45dfa3" },
};

export function fileProblem(buffer, mime) {
  const t = TYPES[mime];
  if (!t) return "Only JPG and PNG photos, or short MP4 and WebM videos, are accepted.";
  if (!Buffer.isBuffer(buffer) || !buffer.length) return "The file is empty. Please try again.";
  if (buffer.length > t.max) return mime.startsWith("image") ? "Photos must be 1 MB or less." : "Videos must be 20 MB or less.";
  if (!t.is(buffer)) return "The file content does not match its type.";
  return null;
}
