import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  appendJobRun,
  listRecordDates,
  readBaselines,
  readJobRuns,
  readLatestRecord,
  readRecord,
  upsertBaseline,
  writeRecord,
} from "./files";
import type { DailyRecord } from "./schema";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "rebound-store-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function record(recDate: string): DailyRecord {
  return {
    recDate,
    sessionDate: "2026-12-08",
    generatedAt: "2026-12-08T21:30:00.000Z",
    aiStatus: "ok",
    market: { regime: "down", qqqClose: 500, qqqMa20: 510 },
    sectorFlows: [
      { etf: "XLK", sectorName: "기술", ret5dPct: 1.2, volumeChangePct: 3.4, inflow: true },
    ],
    picks: [
      {
        rank: 1, ticker: "AAPL", name: "Apple", sectorEtf: "XLK", prevClose: 200,
        priorityGroup: 1, streakType: "down", streakDays: 6, streakReturnPct: -7.2,
        drawdownPct: 7.2, rsi: 34, volumeRatio: 1.3, signalMet: false,
        reasonChart: "6일 연속 하락", reasonNews: null, reasonFlow: null, summary: null,
        buyWindow: "23:30~00:30", sellWindow: "04:30~05:30",
        hourlyProfile: [{ slot: 0, kstHour: "23:30~00:30", avgCumReturnPct: -0.2 }],
        news: [], result: null,
      },
    ],
  };
}

describe("history file store", () => {
  it("returns empty values when nothing has been saved", async () => {
    expect(await listRecordDates(dir)).toEqual([]);
    expect(await readLatestRecord(dir)).toBeUndefined();
    expect(await readBaselines(dir)).toEqual([]);
    expect(await readJobRuns(dir)).toEqual([]);
  });

  it("writes daily records and lists them newest first", async () => {
    await writeRecord(record("2026-12-08"), dir);
    await writeRecord(record("2026-12-09"), dir);
    expect(await listRecordDates(dir)).toEqual(["2026-12-09", "2026-12-08"]);
    expect((await readLatestRecord(dir))?.recDate).toBe("2026-12-09");
    expect((await readRecord("2026-12-08", dir))?.picks[0].ticker).toBe("AAPL");
  });

  it("writes UTF-8 without BOM and reads a file that has a BOM", async () => {
    await writeRecord(record("2026-12-09"), dir);
    const file = path.join(dir, "daily", "2026-12-09.json");
    const bytes = await readFile(file);
    expect(bytes[0]).not.toBe(0xef);

    await mkdir(path.join(dir, "daily"), { recursive: true });
    await writeFile(file, "﻿" + bytes.toString("utf8"), "utf8");
    expect((await readRecord("2026-12-09", dir))?.recDate).toBe("2026-12-09");
  });

  it("rejects an invalid record", async () => {
    const bad = { ...record("2026-12-09"), aiStatus: "maybe" } as unknown as DailyRecord;
    await expect(writeRecord(bad, dir)).rejects.toThrow();
  });

  it("upserts baselines by session date in date order", async () => {
    await upsertBaseline({ sessionDate: "2026-12-08", hitRatioAll: 0.3, sampleCount: 101, marketClosed: false }, dir);
    await upsertBaseline({ sessionDate: "2026-12-05", hitRatioAll: 0.2, sampleCount: 101, marketClosed: false }, dir);
    await upsertBaseline({ sessionDate: "2026-12-08", hitRatioAll: 0.4, sampleCount: 101, marketClosed: false }, dir);
    const list = await readBaselines(dir);
    expect(list.map((b) => b.sessionDate)).toEqual(["2026-12-05", "2026-12-08"]);
    expect(list[1].hitRatioAll).toBe(0.4);
  });

  it("appends job runs", async () => {
    await appendJobRun({ startedAt: "2026-12-08T21:30:00.000Z", finishedAt: null, status: "skipped", message: "휴장" }, dir);
    expect(await readJobRuns(dir)).toHaveLength(1);
  });
});
