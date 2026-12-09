// Daily candles for screen 2: last ~1 month + 20-day moving average. Fetched from Yahoo on page open.
import { fetchDaily } from "@/lib/data/yahoo";
import { NASDAQ100 } from "@/lib/data/universe";

const ALLOWED = new Set(NASDAQ100.map((s) => s.ticker));
const SHOW_BARS = 22; // about one month of trading days

export async function GET(_request: Request, ctx: RouteContext<"/api/chart/[ticker]">) {
  const { ticker: raw } = await ctx.params;
  const ticker = raw.toUpperCase();
  if (!ALLOWED.has(ticker)) {
    return Response.json({ error: "지원하지 않는 종목입니다." }, { status: 404 });
  }
  try {
    const bars = await fetchDaily(ticker, 75);
    const candles = bars.map((b, i) => {
      const window = bars.slice(Math.max(0, i - 19), i + 1);
      const ma20 = window.length === 20 ? window.reduce((a, x) => a + x.close, 0) / 20 : null;
      return { ...b, ma20 };
    });
    return Response.json(
      { ticker, candles: candles.slice(-SHOW_BARS) },
      { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } },
    );
  } catch (err) {
    console.error(`chart ${ticker}:`, err instanceof Error ? err.message : err);
    return Response.json({ error: "차트 데이터를 불러오지 못했습니다." }, { status: 502 });
  }
}
