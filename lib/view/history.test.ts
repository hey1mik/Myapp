import { describe, expect, it } from "vitest";
import { collectTranslations, validatePicks, ruleChartReason } from "@/lib/ai/recommend";
import type { Candidate } from "@/lib/calc/candidates";
import type { Baseline, DailyRecord, Pick } from "@/lib/store/schema";
import { buildHistory, filterPeriod, summarize } from "./history";

function pick(ticker: string, sessionDate: string | null, ret = 0): Pick {
  return {
    rank: 1, ticker, name: ticker, sectorEtf: "XLK", prevClose: 1, priorityGroup: 1,
    streakType: "down", streakDays: 5, streakReturnPct: -5, drawdownPct: 5, rsi: 30,
    volumeRatio: 1, signalMet: false, reasonChart: "x", reasonNews: null, reasonFlow: null,
    summary: null, buyWindow: null, sellWindow: null, hourlyProfile: [], news: [],
    result: sessionDate
      ? { sessionDate, open: 100, close: 100 + ret, returnPct: ret, isHit: ret >= 1, judgedAt: "2026-12-09T00:00:00.000Z" }
      : null,
  };
}

function record(recDate: string, picks: Pick[]): DailyRecord {
  return {
    recDate, sessionDate: "2026-12-01", generatedAt: "2026-12-01T21:30:00.000Z", aiStatus: "ok",
    market: { regime: "down", qqqClose: 1, qqqMa20: 1 }, sectorFlows: [], picks,
  };
}

describe("history view", () => {
  const records = [
    record("2026-12-05", [pick("A", "2026-12-07", 2), pick("B", "2026-12-07", -1)]),
    record("2026-12-03", [pick("C", "2026-12-03", 1.5), pick("D", "2026-12-03", 0.5)]),
    record("2026-12-09", [pick("E", null)]), // not judged yet
  ];
  const baselines: Baseline[] = [
    { sessionDate: "2026-12-03", hitRatioAll: 0.2, sampleCount: 100, marketClosed: false },
    { sessionDate: "2026-12-04", hitRatioAll: null, sampleCount: 0, marketClosed: true },
    { sessionDate: "2026-12-07", hitRatioAll: 0.4, sampleCount: 100, marketClosed: false },
  ];

  it("groups judged picks by session with holidays, newest first", () => {
    const days = buildHistory(records, baselines);
    expect(days.map((d) => [d.kind, d.sessionDate])).toEqual([
      ["judged", "2026-12-07"], ["closed", "2026-12-04"], ["judged", "2026-12-03"],
    ]);
  });

  it("summarizes hit rate and baseline", () => {
    const s = summarize(buildHistory(records, baselines));
    expect(s).toEqual({ dayCount: 2, pickCount: 4, hitRate: 0.5, baselineRate: expect.closeTo(0.3) });
  });

  it("filters by period from the newest day", () => {
    const days = buildHistory(records, baselines);
    expect(filterPeriod(days, 2).map((d) => d.sessionDate)).toEqual(["2026-12-07"]);
    expect(filterPeriod(days, null)).toHaveLength(3);
  });
});

describe("AI response checks", () => {
  const cands = ["A", "B", "C", "D", "E", "F"].map((ticker) => ({ ticker }));
  const raw = (ticker: string, rank: number) => ({
    ticker, rank, reason_chart: "차트", reason_news: "", reason_flow: "흐름", summary: "요약",
  });

  it("accepts 5 unique known picks and renumbers ranks", () => {
    const picks = validatePicks([raw("E", 9), raw("A", 1), raw("B", 2), raw("C", 3), raw("D", 4)], cands);
    expect(picks.map((p) => [p.ticker, p.rank])).toEqual([["A", 1], ["B", 2], ["C", 3], ["D", 4], ["E", 5]]);
    expect(picks[0].reasonNews).toBe("관련 뉴스 없음");
  });

  it("rejects duplicates, unknown tickers and too few picks", () => {
    expect(() => validatePicks([raw("A", 1), raw("A", 2), raw("B", 3), raw("C", 4), raw("D", 5)], cands)).toThrow();
    expect(() => validatePicks([raw("Z", 1), raw("A", 2), raw("B", 3), raw("C", 4), raw("D", 5)], cands)).toThrow();
    expect(() => validatePicks([raw("A", 1)], cands)).toThrow();
  });

  it("keeps only translations of the picked stocks' news", () => {
    const t = collectTranslations(
      [
        { id: "A-1", headline: " 엔비디아, 신제품 공개 ", summary: "" },
        { id: "A-1", headline: "중복", summary: "중복" },
        { id: "Z-1", headline: "후보 밖", summary: "x" },
        { id: "A-2", headline: "  ", summary: "제목 없음" },
      ],
      ["A-1", "A-2"],
    );
    expect([...t.entries()]).toEqual([["A-1", { headline: "엔비디아, 신제품 공개", summary: null }]]);
  });

  it("writes the rule-based chart reason for the AI fallback", () => {
    const c = { streakType: "down", streakDays: 6, drawdownPct: 7.24, rsi: 34.2 } as Candidate;
    expect(ruleChartReason(c)).toBe("6일 연속 하락, 20일 고점 대비 7.2% 하락, RSI 34");
  });
});
