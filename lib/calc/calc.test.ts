import { describe, expect, it } from "vitest";
import { bonusReason, selectBonusPick } from "./bonus";
import { selectCandidates } from "./candidates";
import { hourlyProfile, slotLabel } from "./hourly";
import {
  computeMetrics,
  drawdownPct,
  isReboundSignal,
  reboundScore,
  rsi,
  streak,
  upScore,
  volumeRatio,
  type StockMetrics,
} from "./indicators";
import { hitRatio, isHit, weekdaysBetween } from "./judge";
import { marketRegime } from "./market";
import { sectorFlow } from "./sector";
import { nextWeekday, nyTimeToKst } from "./time";
import type { DailyBar } from "./types";

/** Bars from a list of closes (open = previous close, volume 100 unless given). */
function bars(closes: number[], volumes?: number[]): DailyBar[] {
  return closes.map((c, i) => ({
    date: `2026-01-${String(i + 1).padStart(2, "0")}`,
    open: i === 0 ? c : closes[i - 1],
    high: c,
    low: c,
    close: c,
    volume: volumes?.[i] ?? 100,
  }));
}

describe("F1 indicators", () => {
  it("counts a down streak and its return", () => {
    const s = streak(bars([100, 110, 105, 100, 95]));
    expect(s.type).toBe("down");
    expect(s.days).toBe(3);
    expect(s.returnPct).toBeCloseTo((95 / 110 - 1) * 100);
  });

  it("counts an up streak", () => {
    const s = streak(bars([100, 90, 95, 99]));
    expect(s).toMatchObject({ type: "up", days: 2 });
  });

  it("has no streak when the last close is unchanged", () => {
    expect(streak(bars([100, 100])).type).toBe("none");
  });

  it("computes drawdown from the 20-day high close", () => {
    expect(drawdownPct(bars([100, 120, 108]))).toBeCloseTo(10);
  });

  it("computes RSI 100 for only gains, 0 for only losses", () => {
    const up = bars(Array.from({ length: 20 }, (_, i) => 100 + i));
    const down = bars(Array.from({ length: 20 }, (_, i) => 100 - i));
    expect(rsi(up)).toBe(100);
    expect(rsi(down)).toBe(0);
    expect(rsi(bars([1, 2, 3]))).toBeNaN();
  });

  it("computes RSI around 50 for alternating moves", () => {
    const closes = Array.from({ length: 41 }, (_, i) => (i % 2 === 0 ? 100 : 101));
    expect(rsi(bars(closes))).toBeGreaterThan(40);
    expect(rsi(bars(closes))).toBeLessThan(60);
  });

  it("computes volume ratio vs the previous 20 days", () => {
    const vols = [...Array(20).fill(100), 150];
    expect(volumeRatio(bars(Array(21).fill(10), vols))).toBeCloseTo(1.5);
  });

  it("applies the score formulas", () => {
    expect(reboundScore(10, 30, 1.5)).toBeCloseTo(10 + 10 + 5);
    expect(upScore(4, 1.2)).toBeCloseTo(6);
  });

  it("checks all four rebound signal conditions", () => {
    const ok = { drawdownPct: 6, rsi: 35, volumeRatio: 1.3, closedUp: true };
    expect(isReboundSignal(ok)).toBe(true);
    expect(isReboundSignal({ ...ok, closedUp: false })).toBe(false);
    expect(isReboundSignal({ ...ok, rsi: 41 })).toBe(false);
  });

  it("builds metrics for a stock", () => {
    const m = computeMetrics("AAA", bars(Array.from({ length: 30 }, (_, i) => 100 - i)));
    expect(m.streakType).toBe("down");
    expect(m.streakDays).toBe(29);
    expect(m.prevClose).toBe(71);
    expect(m.closedUp).toBe(false);
  });
});

describe("F1 market regime", () => {
  it("is up when the close is at or above the 20-day average", () => {
    expect(marketRegime(bars([...Array(19).fill(100), 120])).regime).toBe("up");
    expect(marketRegime(bars([...Array(19).fill(100), 80])).regime).toBe("down");
  });
});

describe("F1 candidate selection", () => {
  const base: StockMetrics = {
    ticker: "", prevClose: 1, streakType: "none", streakDays: 0, streakReturnPct: 0,
    drawdownPct: 0, rsi: 50, volumeRatio: 1, closedUp: false, signalMet: false,
    reboundScore: 0, upScore: 0,
  };
  const m = (ticker: string, p: Partial<StockMetrics>): StockMetrics => ({ ...base, ticker, ...p });
  const all = [
    m("D5", { streakType: "down", streakDays: 5, reboundScore: 10 }),
    m("D7", { streakType: "down", streakDays: 7, reboundScore: 20 }),
    m("D3", { streakType: "down", streakDays: 3, reboundScore: 50 }),
    m("SIG", { signalMet: true, reboundScore: 5 }),
    m("U3", { streakType: "up", streakDays: 3, upScore: 3 }),
    m("U4", { streakType: "up", streakDays: 4, upScore: 9 }),
    m("NAN", { rsi: NaN, streakType: "down", streakDays: 9 }),
  ];

  it("prioritises 5+ day down streaks in a down market", () => {
    const c = selectCandidates(all, "down", 4);
    expect(c.map((x) => [x.ticker, x.priorityGroup])).toEqual([
      ["D7", 1], ["D5", 1], ["SIG", 2], ["D3", 3],
    ]);
  });

  it("prioritises 3+ day up streaks in an up market", () => {
    const c = selectCandidates(all, "up", 4);
    expect(c.map((x) => [x.ticker, x.priorityGroup])).toEqual([
      ["U4", 1], ["U3", 1], ["SIG", 2], ["D5", 3], // group 3 by up score (all 0 → input order)
    ]);
  });
});

describe("bonus pick from the strongest sector", () => {
  const base: StockMetrics = {
    ticker: "", prevClose: 1, streakType: "none", streakDays: 0, streakReturnPct: 0,
    drawdownPct: 0, rsi: 50, volumeRatio: 1, closedUp: false, signalMet: false,
    reboundScore: 0, upScore: 0,
  };
  const m = (ticker: string, sectorEtf: string, p: Partial<StockMetrics> = {}) => ({ ...base, ticker, sectorEtf, ...p });
  const flow = (etf: string, ret5dPct: number, inflow: boolean) => ({
    etf, sectorName: etf, ret5dPct, volumeChangePct: inflow ? 5 : -5, inflow,
  });
  const flows = [flow("XLK", 5, false), flow("XLP", 3, true), flow("XLRE", 4, true), flow("XLV", 1, true)];
  const metrics = [
    m("AAPL", "XLK", { streakType: "up", streakDays: 5, upScore: 99 }),
    m("COST", "XLP", { streakType: "up", streakDays: 3, upScore: 2, streakReturnPct: 4.24 }),
    m("PEP", "XLP", { upScore: 50 }),
    m("AMGN", "XLV", { streakType: "up", streakDays: 4, upScore: 9 }),
  ];

  it("takes the top inflow sector with a stock and applies up-market rules", () => {
    const b = selectBonusPick(flows, metrics, []);
    // XLRE (inflow, 4%) has no stock → XLP; COST (3-day up streak) beats PEP (higher score, no streak)
    expect([b?.sector.etf, b?.pick.ticker, b?.pick.priorityGroup]).toEqual(["XLP", "COST", 1]);
    expect(bonusReason(b!.pick)).toBe("3일 연속 상승(+4.2%), RSI 50, 거래량 1배");
  });

  it("skips today's picks and falls back to the next stock or sector", () => {
    expect(selectBonusPick(flows, metrics, ["COST"])?.pick.ticker).toBe("PEP");
    expect(selectBonusPick(flows, metrics, ["COST", "PEP"])?.sector.etf).toBe("XLV");
    expect(selectBonusPick([], metrics, [])).toBeNull();
  });

  it("never picks an overbought stock (RSI 62 or more)", () => {
    const hot = [
      m("COST", "XLP", { streakType: "up", streakDays: 5, upScore: 99, rsi: 62 }),
      m("PEP", "XLP", { upScore: 1, rsi: 61.9 }),
      m("KDP", "XLP", { streakType: "up", streakDays: 4, upScore: 50, rsi: 75 }),
    ];
    expect(selectBonusPick(flows, hot, [])?.pick.ticker).toBe("PEP");
    expect(selectBonusPick([flow("XLP", 3, true)], hot.filter((x) => x.rsi >= 62), [])).toBeNull();
  });
});

describe("F2 sector flow", () => {
  it("marks inflow when 5-day return and volume change are positive", () => {
    const closes = [...Array(20).fill(100), 100, 101, 102, 103, 104, 105];
    const vols = [...Array(21).fill(100), 200, 200, 200, 200, 200];
    const f = sectorFlow(bars(closes, vols));
    expect(f.ret5dPct).toBeCloseTo(5);
    expect(f.volumeChangePct).toBeCloseTo(100);
    expect(f.inflow).toBe(true);
  });
});

describe("F4 hourly profile", () => {
  it("converts New York hours to KST with DST", () => {
    expect(nyTimeToKst("2026-12-09", 9 * 60 + 30)).toBe("23:30"); // EST
    expect(nyTimeToKst("2026-07-09", 9 * 60 + 30)).toBe("22:30"); // EDT
    expect(slotLabel(6, "2026-12-09")).toBe("05:30~06:00");
  });

  it("finds the lowest and highest average hour", () => {
    // 2026-12-08 (EST): 09:30 NY = 14:30Z
    const t = (h: number, m: number) => new Date(Date.UTC(2026, 11, 8, h, m));
    const day = [
      { time: t(14, 0), open: 50, close: 50 }, // pre-market, ignored
      { time: t(14, 30), open: 100, close: 99 },
      { time: t(15, 30), open: 99, close: 98 },
      { time: t(16, 30), open: 98, close: 102 },
    ];
    const r = hourlyProfile(day, "2026-12-09");
    expect(r.profile.map((p) => p.slot)).toEqual([0, 1, 2]);
    expect(r.buyWindow).toBe("00:30~01:30");
    expect(r.sellWindow).toBe("01:30~02:30");
  });
});

describe("F5 judgement", () => {
  it("is a hit at +1% or more", () => {
    expect(isHit(100, 101)).toBe(true);
    expect(isHit(100, 100.99)).toBe(false);
  });

  it("computes the random baseline", () => {
    expect(hitRatio([{ open: 100, close: 102 }, { open: 100, close: 99 }])).toEqual({
      ratio: 0.5, sampleCount: 2,
    });
    expect(hitRatio([]).ratio).toBeNull();
  });

  it("lists weekdays between two dates", () => {
    expect(weekdaysBetween("2026-12-24", "2026-12-28")).toEqual(["2026-12-25"]);
    expect(nextWeekday("2026-12-11")).toBe("2026-12-14");
  });
});
