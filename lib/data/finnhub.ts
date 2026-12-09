// Finnhub Company News API. Free tier: 60 calls/minute — calls are spaced >= 1.1s apart.
import { z } from "zod";
import { readEnv } from "@/lib/env";
import { withRetry } from "./http";

const newsSchema = z.array(
  z.object({
    datetime: z.number(), // unix seconds
    headline: z.string(),
    source: z.string().optional(),
    summary: z.string().optional(),
    url: z.string(),
  }),
);

export interface NewsArticle {
  headline: string;
  summary: string | null;
  url: string;
  source: string | null;
  publishedAt: string; // ISO UTC
}

const MIN_INTERVAL_MS = 1_100;
let lastCall = 0;
async function throttle() {
  const wait = lastCall + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
}

export const hasFinnhubKey = () => Boolean(readEnv("FINNHUB_API_KEY"));

/** News for `ticker` between two YYYY-MM-DD dates, newest first, at most `limit`. */
export async function fetchCompanyNews(
  ticker: string,
  from: string,
  to: string,
  limit = 5,
): Promise<NewsArticle[]> {
  const token = readEnv("FINNHUB_API_KEY");
  if (!token) return [];
  const url = new URL("https://finnhub.io/api/v1/company-news");
  url.searchParams.set("symbol", ticker);
  url.searchParams.set("from", from);
  url.searchParams.set("to", to);

  const data = await withRetry(`Finnhub 뉴스 ${ticker}`, async (signal) => {
    await throttle();
    const res = await fetch(url, { headers: { "X-Finnhub-Token": token }, signal });
    if (!res.ok) throw new Error(`Finnhub ${res.status}`);
    return newsSchema.parse(await res.json());
  });

  return data
    .filter((n) => n.headline.trim() && n.url)
    .sort((a, b) => b.datetime - a.datetime)
    .slice(0, limit)
    .map((n) => ({
      headline: n.headline.trim(),
      summary: n.summary?.trim() ? n.summary.trim().slice(0, 500) : null,
      url: n.url,
      source: n.source?.trim() || null,
      publishedAt: new Date(n.datetime * 1000).toISOString(),
    }));
}
