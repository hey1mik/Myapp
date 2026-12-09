// F1 ④ candidate selection by market regime. Pure function.
import type { StockMetrics } from "./indicators";
import type { Regime } from "./types";

export interface Candidate extends StockMetrics {
  priorityGroup: 1 | 2 | 3;
}

/**
 * Group 1: down market → down streak >= 5 (rebound score order)
 *          up market   → up streak >= 3 (up score order)
 * Group 2: rebound signal met, rebound score order (only if group 1 < count)
 * Group 3: everything else, rebound score (down) / up score (up) order
 */
export function selectCandidates(
  metrics: StockMetrics[],
  regime: Regime,
  count = 10,
): Candidate[] {
  const valid = metrics.filter((m) => Number.isFinite(m.rsi));
  const byRebound = (a: StockMetrics, b: StockMetrics) => b.reboundScore - a.reboundScore;
  const byUp = (a: StockMetrics, b: StockMetrics) => b.upScore - a.upScore;

  const inGroup1 = (m: StockMetrics) =>
    regime === "down"
      ? m.streakType === "down" && m.streakDays >= 5
      : m.streakType === "up" && m.streakDays >= 3;

  const g1 = valid.filter(inGroup1).sort(regime === "down" ? byRebound : byUp);
  const g2 = valid.filter((m) => !inGroup1(m) && m.signalMet).sort(byRebound);
  const g3 = valid
    .filter((m) => !inGroup1(m) && !m.signalMet)
    .sort(regime === "down" ? byRebound : byUp);

  return [
    ...g1.map((m) => ({ ...m, priorityGroup: 1 as const })),
    ...g2.map((m) => ({ ...m, priorityGroup: 2 as const })),
    ...g3.map((m) => ({ ...m, priorityGroup: 3 as const })),
  ].slice(0, count);
}
