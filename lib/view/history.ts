// Screen 3 data shaping (pure; tested).
import type { Baseline, DailyRecord } from "@/lib/store/schema";

export interface HistoryPickRow {
  ticker: string;
  recDate: string;
  open: number;
  close: number;
  returnPct: number;
  isHit: boolean;
}

export type HistoryDay =
  | {
      kind: "judged";
      sessionDate: string;
      picks: HistoryPickRow[];
      hitRate: number; // 0..1
      baseline: number | null; // 0..1
    }
  | { kind: "closed"; sessionDate: string };

/** One entry per judged US session plus market holidays, newest first. */
export function buildHistory(records: DailyRecord[], baselines: Baseline[]): HistoryDay[] {
  const bySession = new Map<string, HistoryPickRow[]>();
  for (const r of records) {
    for (const p of r.picks) {
      if (!p.result) continue;
      const list = bySession.get(p.result.sessionDate) ?? [];
      list.push({
        ticker: p.ticker,
        recDate: r.recDate,
        open: p.result.open,
        close: p.result.close,
        returnPct: p.result.returnPct,
        isHit: p.result.isHit,
      });
      bySession.set(p.result.sessionDate, list);
    }
  }
  const baselineMap = new Map(baselines.map((b) => [b.sessionDate, b]));
  const days: HistoryDay[] = [...bySession.entries()].map(([sessionDate, picks]) => ({
    kind: "judged",
    sessionDate,
    picks,
    hitRate: picks.filter((p) => p.isHit).length / picks.length,
    baseline: baselineMap.get(sessionDate)?.hitRatioAll ?? null,
  }));
  const first = days.reduce<string | null>((min, d) => (min === null || d.sessionDate < min ? d.sessionDate : min), null);
  for (const b of baselines) {
    if (b.marketClosed && first !== null && b.sessionDate >= first) {
      days.push({ kind: "closed", sessionDate: b.sessionDate });
    }
  }
  return days.sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
}

/** Keep days within `calendarDays` of the newest day (null = all). */
export function filterPeriod(days: HistoryDay[], calendarDays: number | null): HistoryDay[] {
  if (calendarDays === null || days.length === 0) return days;
  const newest = new Date(`${days[0].sessionDate}T00:00:00Z`);
  newest.setUTCDate(newest.getUTCDate() - calendarDays + 1);
  const from = newest.toISOString().slice(0, 10);
  return days.filter((d) => d.sessionDate >= from);
}

export function summarize(days: HistoryDay[]) {
  const judged = days.filter((d): d is Extract<HistoryDay, { kind: "judged" }> => d.kind === "judged");
  const picks = judged.flatMap((d) => d.picks);
  const hits = picks.filter((p) => p.isHit).length;
  const baselines = judged.map((d) => d.baseline).filter((b): b is number => b !== null);
  return {
    dayCount: judged.length,
    pickCount: picks.length,
    hitRate: picks.length > 0 ? hits / picks.length : null,
    baselineRate: baselines.length > 0 ? baselines.reduce((a, b) => a + b, 0) / baselines.length : null,
  };
}
