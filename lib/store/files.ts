// Read/write the JSON history files in data/history/.
// Screens only read; scripts/daily.ts (GitHub Actions) writes and the workflow commits.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  baselineSchema,
  dailyRecordSchema,
  jobRunSchema,
  type Baseline,
  type DailyRecord,
  type JobRun,
} from "./schema";

// HISTORY_DIR (optional) points somewhere else, e.g. data/sample for screen development.
export const DEFAULT_HISTORY_DIR = process.env.HISTORY_DIR
  ? path.resolve(process.env.HISTORY_DIR)
  : path.join(process.cwd(), "data", "history");
const MAX_JOB_RUNS = 200;

const dailyDir = (base: string) => path.join(base, "daily");
const baselinesFile = (base: string) => path.join(base, "baselines.json");
const jobRunsFile = (base: string) => path.join(base, "job_runs.json");

async function readJson(file: string): Promise<unknown | undefined> {
  try {
    const text = await readFile(file, "utf8");
    return JSON.parse(text.replace(/^﻿/, ""));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw err;
  }
}

// UTF-8 without BOM, 2-space indent, trailing newline (stable git diffs).
async function writeJson(file: string, data: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data, null, 2) + "\n", "utf8");
}

/** Korean recommendation dates that have a file, newest first. */
export async function listRecordDates(base = DEFAULT_HISTORY_DIR): Promise<string[]> {
  let names: string[];
  try {
    names = await readdir(dailyDir(base));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  return names
    .filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n))
    .map((n) => n.slice(0, 10))
    .sort()
    .reverse();
}

export async function readRecord(
  recDate: string,
  base = DEFAULT_HISTORY_DIR,
): Promise<DailyRecord | undefined> {
  const data = await readJson(path.join(dailyDir(base), `${recDate}.json`));
  return data === undefined ? undefined : dailyRecordSchema.parse(data);
}

export async function readLatestRecord(
  base = DEFAULT_HISTORY_DIR,
): Promise<DailyRecord | undefined> {
  const [latest] = await listRecordDates(base);
  return latest ? readRecord(latest, base) : undefined;
}

export async function readAllRecords(base = DEFAULT_HISTORY_DIR): Promise<DailyRecord[]> {
  const dates = await listRecordDates(base);
  const records = await Promise.all(dates.map((d) => readRecord(d, base)));
  return records.filter((r): r is DailyRecord => r !== undefined);
}

export async function writeRecord(record: DailyRecord, base = DEFAULT_HISTORY_DIR) {
  const valid = dailyRecordSchema.parse(record);
  await writeJson(path.join(dailyDir(base), `${valid.recDate}.json`), valid);
}

export async function readBaselines(base = DEFAULT_HISTORY_DIR): Promise<Baseline[]> {
  return z.array(baselineSchema).parse((await readJson(baselinesFile(base))) ?? []);
}

/** Insert or replace by sessionDate, kept sorted by date. */
export async function upsertBaseline(baseline: Baseline, base = DEFAULT_HISTORY_DIR) {
  const valid = baselineSchema.parse(baseline);
  const list = (await readBaselines(base)).filter((b) => b.sessionDate !== valid.sessionDate);
  list.push(valid);
  list.sort((a, b) => a.sessionDate.localeCompare(b.sessionDate));
  await writeJson(baselinesFile(base), list);
}

export async function readJobRuns(base = DEFAULT_HISTORY_DIR): Promise<JobRun[]> {
  return z.array(jobRunSchema).parse((await readJson(jobRunsFile(base))) ?? []);
}

/** Append a run; only the latest MAX_JOB_RUNS are kept. */
export async function appendJobRun(run: JobRun, base = DEFAULT_HISTORY_DIR) {
  const valid = jobRunSchema.parse(run);
  const list = [...(await readJobRuns(base)), valid].slice(-MAX_JOB_RUNS);
  await writeJson(jobRunsFile(base), list);
}
