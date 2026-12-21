import mysql from "mysql2/promise";
import { env } from "./env.js";

export const pool = mysql.createPool({
  ...env.db,

  // Local development: allow MySQL RSA public-key retrieval.
  // Use only with a trusted local MySQL server.
  ...(env.isProd ? {} : { allowPublicKeyRetrieval: true }),

  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
  decimalNumbers: false,
});

// Every connection stores and reads time as UTC.
pool.pool.on("connection", (c) => c.query("SET time_zone = '+00:00'"));

// Run fn(conn) inside a transaction. Commits on success, rolls back on any error.
export async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
