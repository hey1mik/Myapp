// Bonus pick ("업종 번외 추천"): one stock from the sector with the strongest money flow,
// chosen with the up-market rules of F1 whatever today's market state is. Pure function.
import { selectCandidates, type Candidate } from "./candidates";
import { round, type StockMetrics } from "./indicators";

export interface FlowForBonus {
  etf: string;
  sectorName: string;
  ret5dPct: number;
  volumeChangePct: number;
  inflow: boolean;
}

/** Overbought guard: a stock with RSI at or above this is never the bonus pick (user decision 2026-12-09). */
export const BONUS_MAX_RSI = 62;

export interface BonusPick {
  sector: FlowForBonus;
  pick: Candidate;
}

/**
 * Sector order: money-inflow sectors first, then by 5-day return (highest first).
 * The first sector that has an eligible Nasdaq-100 stock (not already one of today's picks) wins;
 * inside it the stock is chosen by selectCandidates(…, "up"): up streak >= 3, then rebound signal,
 * then up score. Stocks with RSI >= BONUS_MAX_RSI are excluded first.
 */
export function selectBonusPick(
  flows: FlowForBonus[],
  metrics: (StockMetrics & { sectorEtf: string })[],
  excludeTickers: string[],
): BonusPick | null {
  const excluded = new Set(excludeTickers);
  const sectors = [...flows].sort(
    (a, b) => Number(b.inflow) - Number(a.inflow) || b.ret5dPct - a.ret5dPct,
  );
  for (const sector of sectors) {
    const members = metrics.filter(
      (m) => m.sectorEtf === sector.etf && !excluded.has(m.ticker) && m.rsi < BONUS_MAX_RSI,
    );
    const [pick] = selectCandidates(members, "up", 1);
    if (pick) return { sector, pick };
  }
  return null;
}

/** Rule sentence for the bonus pick, e.g. "3일 연속 상승(+4.2%), RSI 61, 거래량 1.3배". */
export function bonusReason(c: Candidate): string {
  const parts: string[] = [];
  if (c.streakType !== "none" && c.streakDays > 0) {
    const sign = c.streakReturnPct > 0 ? "+" : "";
    parts.push(
      `${c.streakDays}일 연속 ${c.streakType === "up" ? "상승" : "하락"}(${sign}${round(c.streakReturnPct, 1)}%)`,
    );
  }
  if (c.signalMet) parts.push("반등 신호 충족");
  parts.push(`RSI ${Math.round(c.rsi)}`);
  parts.push(`거래량 ${round(c.volumeRatio, 2)}배`);
  return parts.join(", ");
}
