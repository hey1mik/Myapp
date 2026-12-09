// F1 ② per-stock indicators and ③ scores. Pure functions.
import type { DailyBar } from "./types";

export interface StockMetrics {
  ticker: string;
  prevClose: number;
  streakType: "down" | "up" | "none";
  streakDays: number;
  streakReturnPct: number;
  drawdownPct: number;
  rsi: number;
  volumeRatio: number;
  closedUp: boolean;
  signalMet: boolean;
  reboundScore: number;
  upScore: number;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const round = (x: number, digits = 2) => {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
};

/**
 * Consecutive down (or up) closes counted back from the last bar.
 * Return is from the close before the streak started to the last close.
 */
export function streak(bars: DailyBar[]): {
  type: "down" | "up" | "none";
  days: number;
  returnPct: number;
} {
  const n = bars.length;
  if (n < 2) return { type: "none", days: 0, returnPct: 0 };
  const last = bars[n - 1].close;
  const prev = bars[n - 2].close;
  if (last === prev) return { type: "none", days: 0, returnPct: 0 };
  const type = last < prev ? "down" : "up";
  let days = 0;
  for (let i = n - 1; i >= 1; i--) {
    const c = bars[i].close;
    const p = bars[i - 1].close;
    if (type === "down" ? c < p : c > p) days++;
    else break;
  }
  const base = bars[n - 1 - days].close;
  return { type, days, returnPct: (last / base - 1) * 100 };
}

/** Drop (%) of the last close from the highest close of the last `window` bars. >= 0 */
export function drawdownPct(bars: DailyBar[], window = 20): number {
  const recent = bars.slice(-window);
  const high = Math.max(...recent.map((b) => b.close));
  const last = bars[bars.length - 1].close;
  return ((high - last) / high) * 100;
}

/** RSI with Wilder smoothing. Needs at least period + 1 bars. */
export function rsi(bars: DailyBar[], period = 14): number {
  if (bars.length < period + 1) return NaN;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = bars[i].close - bars[i - 1].close;
    if (d > 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  for (let i = period + 1; i < bars.length; i++) {
    const d = bars[i].close - bars[i - 1].close;
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
  }
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

/** Last volume ÷ average volume of the `window` bars before it. */
export function volumeRatio(bars: DailyBar[], window = 20): number {
  const last = bars[bars.length - 1].volume;
  const before = bars.slice(-window - 1, -1).map((b) => b.volume);
  const avg = mean(before);
  return avg > 0 ? last / avg : 0;
}

export const reboundScore = (drawdown: number, rsiValue: number, volRatio: number) =>
  drawdown + (40 - rsiValue) + (volRatio - 1) * 10;

export const upScore = (streakReturn: number, volRatio: number) =>
  streakReturn + (volRatio - 1) * 10;

/** Rebound signal: drawdown >= 5%, RSI <= 40, volume ratio >= 1.2, closed up. */
export const isReboundSignal = (m: {
  drawdownPct: number;
  rsi: number;
  volumeRatio: number;
  closedUp: boolean;
}) => m.drawdownPct >= 5 && m.rsi <= 40 && m.volumeRatio >= 1.2 && m.closedUp;

export function computeMetrics(ticker: string, bars: DailyBar[]): StockMetrics {
  const last = bars[bars.length - 1];
  const s = streak(bars);
  const dd = drawdownPct(bars);
  const r = rsi(bars);
  const vr = volumeRatio(bars);
  const closedUp = last.close > last.open;
  return {
    ticker,
    prevClose: last.close,
    streakType: s.type,
    streakDays: s.days,
    streakReturnPct: s.returnPct,
    drawdownPct: dd,
    rsi: r,
    volumeRatio: vr,
    closedUp,
    signalMet: isReboundSignal({ drawdownPct: dd, rsi: r, volumeRatio: vr, closedUp }),
    reboundScore: reboundScore(dd, r, vr),
    upScore: upScore(s.returnPct, vr),
  };
}
