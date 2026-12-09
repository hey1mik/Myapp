// F5 hit judgement and random baseline. Pure functions.

export const HIT_THRESHOLD_PCT = 1;

export const returnPct = (open: number, close: number) => ((close - open) / open) * 100;

/** Hit = regular-session close is at least +1% above the open. */
export const isHit = (open: number, close: number) =>
  returnPct(open, close) >= HIT_THRESHOLD_PCT;

/** Share of stocks that hit on one session (random-pick expected hit rate). */
export function hitRatio(bars: { open: number; close: number }[]): {
  ratio: number | null;
  sampleCount: number;
} {
  const valid = bars.filter((b) => b.open > 0 && Number.isFinite(b.close));
  if (valid.length === 0) return { ratio: null, sampleCount: 0 };
  const hits = valid.filter((b) => isHit(b.open, b.close)).length;
  return { ratio: hits / valid.length, sampleCount: valid.length };
}

/** Weekdays strictly between two YYYY-MM-DD dates (candidate market holidays). */
export function weekdaysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  while (d < end) {
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
