// Cached reads for the screens. The history files only change when GitHub Actions
// commits and Vercel redeploys, so each deploy prerenders with the files it ships.
import { cacheLife } from "next/cache";
import {
  readAllRecords,
  readBaselines,
  readJobRuns,
  readLatestRecord,
  readRecord,
} from "./files";

export async function getLatestRecord() {
  "use cache";
  cacheLife("hours");
  return (await readLatestRecord()) ?? null;
}

export async function getRecord(recDate: string) {
  "use cache";
  cacheLife("hours");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(recDate)) return null;
  return (await readRecord(recDate)) ?? null;
}

export async function getAllRecords() {
  "use cache";
  cacheLife("hours");
  return readAllRecords();
}

export async function getBaselines() {
  "use cache";
  cacheLife("hours");
  return readBaselines();
}

export async function getLastJobRun() {
  "use cache";
  cacheLife("hours");
  const runs = await readJobRuns();
  return runs[runs.length - 1] ?? null;
}
