import bcrypt from "bcryptjs";
import crypto from "node:crypto";

const ROUNDS = 12;
export const hashPassword = (plain) => bcrypt.hash(plain, ROUNDS);
export const checkPassword = (plain, hash) => bcrypt.compare(plain, hash);

// Rule for passwords people choose themselves
export function passwordProblem(pw) {
  if (typeof pw !== "string" || pw.length < 8) return "Password must be at least 8 characters.";
  if (pw.length > 72) return "Password must be at most 72 characters.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Password must contain at least one letter and one number.";
  return null;
}

// Temporary password for new or reset accounts: 12 characters, always has upper, lower and a digit.
export function makeTemporaryPassword() {
  const pick = (set) => set[crypto.randomInt(set.length)];
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ", lower = "abcdefghijkmnpqrstuvwxyz", digits = "23456789";
  const chars = [pick(upper), pick(lower), pick(digits)];
  const all = upper + lower + digits;
  while (chars.length < 12) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {         // shuffle
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
