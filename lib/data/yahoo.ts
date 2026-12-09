// Yahoo Finance (yahoo-finance2, unofficial). Daily and hourly bars.
import YahooFinance from "yahoo-finance2";
import type { DailyBar, IntradayBar } from "@/lib/calc/types";
import { nyDate } from "@/lib/calc/time";
import { withRetry } from "./http";

let client: InstanceType<typeof YahooFinance> | undefined;
function yf() {
  client ??= new YahooFinance({ suppressNotices: ["yahooSurvey"] });
  return client;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Daily bars for the last `calendarDays` days, oldest first. Incomplete rows are dropped. */
export async function fetchDaily(ticker: string, calendarDays = 110): Promise<DailyBar[]> {
  const result = await withRetry(`Yahoo 일봉 ${ticker}`, () =>
    yf().chart(ticker, { period1: new Date(Date.now() - calendarDays * DAY_MS), interval: "1d" }),
  );
  const bars: DailyBar[] = [];
  for (const q of result.quotes) {
    if (q.open == null || q.close == null || q.high == null || q.low == null) continue;
    bars.push({
      date: nyDate(q.date),
      open: q.open,
      high: q.high,
      low: q.low,
      close: q.close,
      volume: q.volume ?? 0,
    });
  }
  return bars;
}

/** Hourly bars (regular session only), last `calendarDays` days. */
export async function fetchHourly(ticker: string, calendarDays = 90): Promise<IntradayBar[]> {
  const result = await withRetry(`Yahoo 1시간봉 ${ticker}`, () =>
    yf().chart(ticker, {
      period1: new Date(Date.now() - calendarDays * DAY_MS),
      interval: "1h",
      includePrePost: false,
    }),
  );
  return result.quotes
    .filter((q) => q.open != null && q.close != null)
    .map((q) => ({ time: q.date, open: q.open as number, close: q.close as number }));
}
