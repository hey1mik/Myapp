// F2 sector ETF money flow. Pure function.
import type { DailyBar } from "./types";

/**
 * 5-day return (%) and volume change (%):
 * average volume of the last 5 bars ÷ average of the 20 bars before them − 1.
 * Inflow = both > 0.
 */
export function sectorFlow(bars: DailyBar[]): {
  ret5dPct: number;
  volumeChangePct: number;
  inflow: boolean;
} {
  const n = bars.length;
  const last = bars[n - 1].close;
  const base = bars[n - 6].close;
  const ret5dPct = (last / base - 1) * 100;
  const avg = (xs: DailyBar[]) => xs.reduce((a, b) => a + b.volume, 0) / xs.length;
  const recent = avg(bars.slice(-5));
  const before = avg(bars.slice(-25, -5));
  const volumeChangePct = before > 0 ? (recent / before - 1) * 100 : 0;
  return { ret5dPct, volumeChangePct, inflow: ret5dPct > 0 && volumeChangePct > 0 };
}
