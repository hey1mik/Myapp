// F1 ① market regime from QQQ. Pure function.
import type { DailyBar, Regime } from "./types";

/** up if the last QQQ close >= average of the last `window` closes (including it). */
export function marketRegime(
  qqq: DailyBar[],
  window = 20,
): { regime: Regime; qqqClose: number; qqqMa20: number } {
  const recent = qqq.slice(-window);
  const ma = recent.reduce((a, b) => a + b.close, 0) / recent.length;
  const close = qqq[qqq.length - 1].close;
  return { regime: close >= ma ? "up" : "down", qqqClose: close, qqqMa20: ma };
}
