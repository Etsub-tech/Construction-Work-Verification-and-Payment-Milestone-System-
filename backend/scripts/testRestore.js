// Tested restore (NFR-17): takes a fresh backup, restores it into a throw-away database and checks that
// every table has the same number of rows as the live one. Safe to run any time: the live data is never touched.
//   npm run restore:test
import mysql from "mysql2/promise";
import { env } from "../src/config/env.js";
import { runBackup } from "./backup.js";
import { restoreBackup } from "./restore.js";

const scratch = `${env.db.database}_restore_test`;
const conn = await mysql.createConnection({ ...env.db, database: undefined });
let failed = false;
try {
  const file = await runBackup();
  console.log(`Backup taken: ${file}`);
  await conn.query(`DROP DATABASE IF EXISTS \`${scratch}\``);
  await conn.query(`CREATE DATABASE \`${scratch}\` CHARACTER SET utf8mb4`);
  await restoreBackup(file, scratch);

  const [tables] = await conn.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE'", [env.db.database]);
  for (const { t } of tables) {
    const [[a]] = await conn.query(`SELECT COUNT(*) AS n FROM \`${env.db.database}\`.\`${t}\``);
    const [[b]] = await conn.query(`SELECT COUNT(*) AS n FROM \`${scratch}\`.\`${t}\``);
    const same = a.n === b.n;
    if (!same) failed = true;
    console.log(`${same ? "OK  " : "FAIL"} ${t}: live ${a.n}, restored ${b.n}`);
  }
  const [trig] = await conn.query("SELECT COUNT(*) AS n FROM information_schema.triggers WHERE trigger_schema = ?", [scratch]);
  console.log(`${trig[0].n > 0 ? "OK  " : "FAIL"} triggers restored: ${trig[0].n}`);
  if (!trig[0].n) failed = true;
} catch (e) {
  console.error("RESTORE TEST FAILED:", e.message);
  failed = true;
} finally {
  await conn.query(`DROP DATABASE IF EXISTS \`${scratch}\``);
  await conn.end();
}
console.log(failed ? "RESTORE TEST FAILED" : "RESTORE TEST PASSED");
process.exit(failed ? 1 : 0);
