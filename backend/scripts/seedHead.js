// Creates the FIRST Head Engineer (there is no public sign-up):  npm run seed:head
// Uses SEED_HEAD_NAME / SEED_HEAD_EMAIL / SEED_HEAD_PASSWORD from .env. Does nothing if that email exists.
import { pool } from "../src/config/db.js";
import { hashPassword, passwordProblem } from "../src/utils/password.js";

const name = process.env.SEED_HEAD_NAME || "Head Engineer";
const email = (process.env.SEED_HEAD_EMAIL || "").toLowerCase();
const password = process.env.SEED_HEAD_PASSWORD || "";
if (!email) { console.error("Set SEED_HEAD_EMAIL in .env"); process.exit(1); }
const problem = passwordProblem(password);
if (problem) { console.error(`SEED_HEAD_PASSWORD: ${problem}`); process.exit(1); }

const [existing] = await pool.query("SELECT id FROM users WHERE email = ?", [email]);
if (existing.length) console.log(`${email} already exists. Nothing to do.`);
else {
  await pool.query("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES (?, ?, ?, 'head', 0)", [name, email, await hashPassword(password)]);
  console.log(`Head Engineer created: ${email}`);
}
await pool.end();
