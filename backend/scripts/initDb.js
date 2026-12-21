// Creates the database (if missing) and all tables:  npm run db:init
import fs from "node:fs";
import mysql from "mysql2/promise";
import { env } from "../src/config/env.js";

const conn = await mysql.createConnection({
  ...env.db,
  database: undefined,
  multipleStatements: true,

  // Development only: allow RSA public-key retrieval.
  ...(env.isProd ? {} : { allowPublicKeyRetrieval: true }),
});
await conn.query(`CREATE DATABASE IF NOT EXISTS \`${env.db.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
await conn.query(`USE \`${env.db.database}\``);
await conn.query(fs.readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
await conn.end();
console.log(`Database "${env.db.database}" is ready.`);
