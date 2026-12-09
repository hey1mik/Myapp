// Daily pipeline entry, run by GitHub Actions at 21:30 UTC (06:30 KST).
// Writes data/history/ (the workflow commits it).
// Local run: `npm run daily` (reads .env.local, ignoring a BOM).
// HISTORY_DIR=<dir> writes somewhere else (useful for trying it out).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "dotenv";
import { runDaily } from "@/lib/pipeline/daily";

function loadLocalEnv() {
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8").replace(/^﻿/, "");
    for (const [key, value] of Object.entries(parse(text))) {
      process.env[key] ??= value;
    }
  }
}

async function main() {
  loadLocalEnv();
  const base = process.env.HISTORY_DIR ? path.resolve(process.env.HISTORY_DIR) : undefined;
  const outcome = await runDaily({
    base,
    log: (msg) => console.log(`[${new Date().toISOString()}] ${msg}`),
  });
  console.log(`${outcome.status}: ${outcome.message}`);
}

main().catch((err) => {
  console.error("실패:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
