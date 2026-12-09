// F4 favourable buy/sell hours. Pure function.
// For each trading day: cumulative return of each hourly close vs that day's open.
// Average per hour slot; buy = lowest average, sell = highest average.
import { nyDate, nyMinutes, nyTimeToKst } from "./time";
import type { IntradayBar } from "./types";

const OPEN = 9 * 60 + 30; // 09:30 New York
const CLOSE = 16 * 60; // 16:00 New York

export interface HourlyResult {
  profile: { slot: number; kstHour: string; avgCumReturnPct: number }[];
  buyWindow: string | null;
  sellWindow: string | null;
}

/** Slot n starts at 09:30 + n hours (last slot 15:30–16:00). */
export function slotStart(slot: number): number {
  return OPEN + slot * 60;
}

/** KST label of a slot on a given US trading date, e.g. "23:30~00:30". */
export function slotLabel(slot: number, usDate: string): string {
  const start = slotStart(slot);
  const end = Math.min(start + 60, CLOSE);
  return `${nyTimeToKst(usDate, start)}~${nyTimeToKst(usDate, end)}`;
}

/**
 * @param bars   hourly bars (any session); only regular-session bars are used
 * @param labelDate US date used to convert slots to KST (DST of that day)
 */
export function hourlyProfile(bars: IntradayBar[], labelDate: string): HourlyResult {
  const days = new Map<string, IntradayBar[]>();
  for (const b of bars) {
    const min = nyMinutes(b.time);
    if (min < OPEN || min >= CLOSE) continue;
    if (!Number.isFinite(b.open) || !Number.isFinite(b.close)) continue;
    const key = nyDate(b.time);
    const list = days.get(key) ?? [];
    list.push(b);
    days.set(key, list);
  }

  const sums = new Map<number, { total: number; count: number }>();
  for (const list of days.values()) {
    list.sort((a, b) => a.time.getTime() - b.time.getTime());
    const first = list[0];
    if (nyMinutes(first.time) !== OPEN || first.open <= 0) continue; // need the opening bar
    for (const b of list) {
      const slot = Math.floor((nyMinutes(b.time) - OPEN) / 60);
      const cum = (b.close / first.open - 1) * 100;
      const s = sums.get(slot) ?? { total: 0, count: 0 };
      s.total += cum;
      s.count += 1;
      sums.set(slot, s);
    }
  }

  const profile = [...sums.entries()]
    .sort(([a], [b]) => a - b)
    .map(([slot, s]) => ({
      slot,
      kstHour: slotLabel(slot, labelDate),
      avgCumReturnPct: s.total / s.count,
    }));
  if (profile.length === 0) return { profile, buyWindow: null, sellWindow: null };

  const min = profile.reduce((a, b) => (b.avgCumReturnPct < a.avgCumReturnPct ? b : a));
  const max = profile.reduce((a, b) => (b.avgCumReturnPct > a.avgCumReturnPct ? b : a));
  return { profile, buyWindow: min.kstHour, sellWindow: max.kstHour };
}
