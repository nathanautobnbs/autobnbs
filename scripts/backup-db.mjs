// Weekly database backup you run yourself (Supabase Free has no backups
// you can download). Saves every table to backups/<date>/<table>.json in
// this folder. backups/ is in .gitignore: never commit it, it holds
// customers' personal information. Keep the folder somewhere private and
// delete old copies you no longer need (the privacy policy's retention
// periods still apply to backups).
//
//   node --env-file=.env.local scripts/backup-db.mjs
//
// Optional, fuller backup: if SUPABASE_DB_URL is set (Supabase > Connect >
// Session pooler connection string, with your database password) and
// pg_dump is installed, it also writes backups/<date>/database.sql, a
// complete dump you can restore with psql. Pictures and videos in Storage
// are not included.
//
// It only reads. Nothing in the database is changed.
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY: run with node --env-file=.env.local scripts/backup-db.mjs");
  process.exit(2);
}

// Every table created in supabase/*.sql.
const sql = readdirSync("supabase")
  .filter((f) => f.endsWith(".sql"))
  .map((f) => readFileSync(join("supabase", f), "utf8"))
  .join("\n")
  .toLowerCase();
const tables = [...new Set([...sql.matchAll(/create table if not exists (?:public\.)?([a-z_]+)/g)].map((m) => m[1]))].sort();

const date = new Date().toISOString().slice(0, 10);
const dir = join("backups", date);
mkdirSync(dir, { recursive: true });

const headers = { apikey: key, Authorization: `Bearer ${key}` };
const PAGE = 1000;
let total = 0;
let failed = 0;
for (const t of tables) {
  const rows = [];
  try {
    for (let from = 0; ; from += PAGE) {
      const res = await fetch(`${url}/rest/v1/${t}?select=*`, { headers: { ...headers, Range: `${from}-${from + PAGE - 1}` } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const page = await res.json();
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    writeFileSync(join(dir, `${t}.json`), JSON.stringify(rows, null, 2));
    total += rows.length;
    console.log(`${t}: ${rows.length}`);
  } catch (err) {
    failed++;
    console.error(`${t}: FAILED (${err.message})`);
  }
}

// Sign-in accounts (auth.users), which aren't a REST table.
try {
  const users = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`${url}/auth/v1/admin/users?page=${page}&per_page=1000`, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    users.push(...(body.users ?? []));
    if ((body.users ?? []).length < 1000) break;
  }
  writeFileSync(join(dir, "auth_users.json"), JSON.stringify(users, null, 2));
  console.log(`auth users: ${users.length}`);
} catch (err) {
  failed++;
  console.error(`auth users: FAILED (${err.message})`);
}

if (process.env.SUPABASE_DB_URL) {
  try {
    execFileSync("pg_dump", ["--no-owner", "--no-privileges", "--schema=public", "--schema=auth", "-f", join(dir, "database.sql"), process.env.SUPABASE_DB_URL], { stdio: "inherit" });
    console.log("pg_dump: database.sql written");
  } catch (err) {
    failed++;
    console.error(`pg_dump: FAILED (${err.message.split("\n")[0]}). Is pg_dump installed and on PATH?`);
  }
}

console.log(`\n${total} rows from ${tables.length} tables saved to ${dir}${failed ? `, ${failed} failed` : ""}.`);
process.exit(failed ? 1 : 0);
