// Daily pipeline (PRD "자동 실행"): F5 → F1 → F2 → F3 → F4 → save.
// Runs in GitHub Actions via scripts/daily.ts; writes JSON files under data/history.
import {
  aiBonusReasons,
  aiRecommend,
  aiTranslateNews,
  type BonusReasons,
  ruleChartReason,
  type AiPick,
  type CandidateInput,
  type NewsTranslation,
} from "@/lib/ai/recommend";
import { bonusReason, selectBonusPick } from "@/lib/calc/bonus";
import { selectCandidates } from "@/lib/calc/candidates";
import { hourlyProfile } from "@/lib/calc/hourly";
import { computeMetrics, round } from "@/lib/calc/indicators";
import { hitRatio, isHit, returnPct, weekdaysBetween } from "@/lib/calc/judge";
import { marketRegime } from "@/lib/calc/market";
import { sectorFlow } from "@/lib/calc/sector";
import { kstDate, nextWeekday, nyDate, nyMinutes } from "@/lib/calc/time";
import type { DailyBar } from "@/lib/calc/types";
import { fetchCompanyNews, hasFinnhubKey, type NewsArticle } from "@/lib/data/finnhub";
import { mapLimit } from "@/lib/data/http";
import { NASDAQ100, SECTORS, sectorName } from "@/lib/data/universe";
import { fetchDaily, fetchHourly } from "@/lib/data/yahoo";
import {
  appendJobRun,
  DEFAULT_HISTORY_DIR,
  readAllRecords,
  readBaselines,
  upsertBaseline,
  writeRecord,
} from "@/lib/store/files";
import type { DailyRecord, Pick } from "@/lib/store/schema";

const MIN_BARS = 30;
type Log = (msg: string) => void;

export interface DailyOptions {
  now?: Date;
  base?: string;
  log?: Log;
}

export interface DailyOutcome {
  status: "success" | "skipped";
  message: string;
  recDate: string;
}

/** Drop today's bar when the US session has not closed yet (manual runs during market hours). */
function dropOpenSession(bars: DailyBar[], now: Date): DailyBar[] {
  const last = bars[bars.length - 1];
  if (last && last.date === nyDate(now) && nyMinutes(now) < 16 * 60 + 15) return bars.slice(0, -1);
  return bars;
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Id that links a news article sent to F3 with its Korean translation, e.g. "NVDA-1". */
const newsId = (ticker: string, index: number) => `${ticker}-${index + 1}`;

export async function runDaily(opts: DailyOptions = {}): Promise<DailyOutcome> {
  const now = opts.now ?? new Date();
  const base = opts.base ?? DEFAULT_HISTORY_DIR;
  const log: Log = opts.log ?? (() => {});
  const startedAt = now.toISOString();
  const recDate = kstDate(now);

  try {
    const outcome = await pipeline(now, base, recDate, log);
    await appendJobRun(
      { startedAt, finishedAt: new Date().toISOString(), status: outcome.status, message: outcome.message },
      base,
    );
    return outcome;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await appendJobRun(
      { startedAt, finishedAt: new Date().toISOString(), status: "failed", message },
      base,
    );
    throw err;
  }
}

async function pipeline(now: Date, base: string, recDate: string, log: Log): Promise<DailyOutcome> {
  // ── Prices ────────────────────────────────────────────────
  log("일봉 수집 중 (QQQ, 업종 ETF 11개, 나스닥100)");
  const symbols = ["QQQ", ...SECTORS.map((s) => s.etf), ...NASDAQ100.map((s) => s.ticker)];
  const failed: string[] = [];
  const barsList = await mapLimit(symbols, 8, async (sym) => {
    try {
      return dropOpenSession(await fetchDaily(sym), now);
    } catch {
      failed.push(sym);
      return [] as DailyBar[];
    }
  });
  const bars = new Map(symbols.map((s, i) => [s, barsList[i]]));
  const qqq = bars.get("QQQ") ?? [];
  if (qqq.length < MIN_BARS) throw new Error("QQQ 일봉을 받지 못했습니다");
  if (failed.length > 0) log(`일봉 수집 실패: ${failed.join(", ")}`);
  const sessionDate = qqq[qqq.length - 1].date;
  const sessionDates = qqq.map((b) => b.date);

  // ── F5: judge earlier recommendations ─────────────────────
  const judged = await judgePrevious(bars, sessionDates, base, log);

  // ── Skip when there is no new trading day ─────────────────
  const records = await readAllRecords(base);
  if (records.some((r) => r.recDate === recDate)) {
    return { status: "skipped", message: `${recDate} 추천이 이미 있습니다. ${judged}`, recDate };
  }
  if (records[0] && records[0].sessionDate >= sessionDate) {
    return {
      status: "skipped",
      message: `새 거래일 데이터가 없습니다(기준 거래일 ${sessionDate}, 휴장 또는 주말). ${judged}`,
      recDate,
    };
  }

  // ── F1: market regime + candidates ────────────────────────
  const market = marketRegime(qqq);
  log(`시장 상태: ${market.regime === "up" ? "상승장" : "하락장"} (기준 거래일 ${sessionDate})`);
  const metrics = NASDAQ100.flatMap((s) => {
    const b = bars.get(s.ticker) ?? [];
    // only stocks whose last bar is the same session as QQQ
    if (b.length < MIN_BARS || b[b.length - 1].date !== sessionDate) return [];
    return [computeMetrics(s.ticker, b.slice(-60))];
  });
  const candidates = selectCandidates(metrics, market.regime, 10);
  if (candidates.length < 5) throw new Error(`후보가 ${candidates.length}개뿐입니다`);

  // ── F2: sector flows ──────────────────────────────────────
  const sectorFlows = SECTORS.flatMap((s) => {
    const b = bars.get(s.etf) ?? [];
    if (b.length < 26) return [];
    return [{ etf: s.etf, sectorName: s.sectorName, ...sectorFlow(b) }];
  });

  // ── F3: news + AI ─────────────────────────────────────────
  const stockInfo = new Map(NASDAQ100.map((s) => [s.ticker, s]));
  const newsTo = nyDate(now);
  const newsFrom = addDays(newsTo, -3);
  const newsByTicker = new Map<string, NewsArticle[]>();
  if (hasFinnhubKey()) {
    log("뉴스 수집 중 (Finnhub)");
    for (const c of candidates) {
      try {
        newsByTicker.set(c.ticker, await fetchCompanyNews(c.ticker, newsFrom, newsTo));
      } catch (err) {
        log(`뉴스 실패 ${c.ticker}: ${err instanceof Error ? err.message : err}`);
        newsByTicker.set(c.ticker, []);
      }
    }
  } else {
    log("FINNHUB_API_KEY가 없어 뉴스 없이 진행합니다");
  }

  const inputs: CandidateInput[] = candidates.map((c) => {
    const info = stockInfo.get(c.ticker)!;
    return {
      ...c,
      name: info.name,
      sectorEtf: info.sectorEtf,
      sectorName: sectorName(info.sectorEtf),
      news: (newsByTicker.get(c.ticker) ?? []).map((n) => ({ headline: n.headline, summary: n.summary })),
    };
  });

  const problems: string[] = []; // short reasons kept in job_runs.json for diagnosis
  let aiStatus: "ok" | "failed" = "ok";
  let aiPicks: AiPick[];
  let topPickReason: string | null = null;
  try {
    log("AI 추천 생성 중");
    ({ picks: aiPicks, topPickReason } = await aiRecommend(market.regime, inputs, sectorFlows));
  } catch (err) {
    aiStatus = "failed";
    const reason = err instanceof Error ? err.message : String(err);
    problems.push(`AI 실패: ${reason}`);
    log(`AI 실패, F1 순서 상위 5개로 대체: ${reason}`);
    aiPicks = inputs.slice(0, 5).map((c, i) => ({
      ticker: c.ticker,
      rank: i + 1,
      reasonChart: ruleChartReason(c),
      reasonNews: "",
      reasonFlow: "",
      summary: "",
    }));
  }

  // 업종 번외 추천: strongest-flow sector, up-market rules, not one of the 5 picks
  const withSector = metrics.map((m) => ({ ...m, sectorEtf: stockInfo.get(m.ticker)!.sectorEtf }));
  const bonus = selectBonusPick(sectorFlows, withSector, aiPicks.map((p) => p.ticker));
  let bonusAi: BonusReasons | null = null;
  if (bonus) {
    const { sector, pick } = bonus;
    log(`업종 번외 추천: ${sector.sectorName} → ${pick.ticker}`);
    if (hasFinnhubKey() && !newsByTicker.has(pick.ticker)) {
      try {
        newsByTicker.set(pick.ticker, await fetchCompanyNews(pick.ticker, newsFrom, newsTo));
      } catch (err) {
        log(`뉴스 실패 ${pick.ticker}: ${err instanceof Error ? err.message : err}`);
      }
    }
    const info = stockInfo.get(pick.ticker)!;
    try {
      bonusAi = await aiBonusReasons({
        regime: market.regime,
        sector,
        stock: {
          ...pick,
          name: info.name,
          sectorEtf: info.sectorEtf,
          sectorName: sector.sectorName,
          news: (newsByTicker.get(pick.ticker) ?? []).map((n) => ({ headline: n.headline, summary: n.summary })),
        },
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      problems.push(`번외편 근거 실패: ${reason}`);
      log(`번외편 AI 근거 실패, 규칙 문장만 저장: ${reason}`);
    }
  }

  // News of the 5 picks and the bonus stock → Korean (separate AI call; on failure the news stays English)
  let translations = new Map<string, NewsTranslation>();
  const translateTickers = [...aiPicks.map((p) => p.ticker), ...(bonus ? [bonus.pick.ticker] : [])];
  const toTranslate = translateTickers.flatMap((ticker) =>
    (newsByTicker.get(ticker) ?? []).map((n, i) => ({ id: newsId(ticker, i), headline: n.headline, summary: n.summary })),
  );
  if (toTranslate.length > 0) {
    try {
      log(`뉴스 번역 중 (${toTranslate.length}건)`);
      translations = await aiTranslateNews(toTranslate);
      log(`뉴스 번역 ${translations.size}건 완료`);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      problems.push(`번역 실패: ${reason}`);
      log(`뉴스 번역 실패, 영어로 저장: ${reason}`);
    }
  }

  const newsWithKo = (ticker: string) =>
    (newsByTicker.get(ticker) ?? []).map((n, i) => {
      const ko = translations.get(newsId(ticker, i));
      return { ...n, headlineKo: ko?.headline ?? null, summaryKo: ko?.summary ?? null };
    });

  // ── F4: hourly profile of the 5 picks (and the bonus stock) ─
  const tradeDate = nextWeekday(sessionDate); // DST of the day the user trades
  const picks: Pick[] = [];
  for (const p of aiPicks) {
    const c = inputs.find((x) => x.ticker === p.ticker)!;
    let hourly = { profile: [] as Pick["hourlyProfile"], buyWindow: null as string | null, sellWindow: null as string | null };
    try {
      hourly = hourlyProfile(await fetchHourly(c.ticker), tradeDate);
    } catch (err) {
      log(`1시간봉 실패 ${c.ticker}: ${err instanceof Error ? err.message : err}`);
    }
    picks.push({
      rank: p.rank,
      ticker: c.ticker,
      name: c.name,
      sectorEtf: c.sectorEtf,
      prevClose: round(c.prevClose, 4),
      priorityGroup: c.priorityGroup,
      streakType: c.streakType,
      streakDays: c.streakDays,
      streakReturnPct: round(c.streakReturnPct),
      drawdownPct: round(c.drawdownPct),
      rsi: round(c.rsi, 1),
      volumeRatio: round(c.volumeRatio),
      signalMet: c.signalMet,
      reasonChart: p.reasonChart,
      reasonNews: aiStatus === "ok" ? p.reasonNews : null,
      reasonFlow: aiStatus === "ok" ? p.reasonFlow : null,
      summary: aiStatus === "ok" ? p.summary : null,
      buyWindow: hourly.buyWindow,
      sellWindow: hourly.sellWindow,
      hourlyProfile: hourly.profile.map((h) => ({ ...h, avgCumReturnPct: round(h.avgCumReturnPct, 3) })),
      news: newsWithKo(c.ticker),
      result: null,
    });
  }

  let sectorBonus: DailyRecord["sectorBonus"] = null;
  if (bonus) {
    const { sector, pick } = bonus;
    let hourly = { buyWindow: null as string | null, sellWindow: null as string | null };
    try {
      hourly = hourlyProfile(await fetchHourly(pick.ticker), tradeDate);
    } catch (err) {
      log(`1시간봉 실패 ${pick.ticker}: ${err instanceof Error ? err.message : err}`);
    }
    sectorBonus = {
      etf: sector.etf,
      sectorName: sector.sectorName,
      ret5dPct: round(sector.ret5dPct),
      volumeChangePct: round(sector.volumeChangePct),
      inflow: sector.inflow,
      ticker: pick.ticker,
      name: stockInfo.get(pick.ticker)!.name,
      prevClose: round(pick.prevClose, 4),
      streakType: pick.streakType,
      streakDays: pick.streakDays,
      streakReturnPct: round(pick.streakReturnPct),
      rsi: round(pick.rsi, 1),
      volumeRatio: round(pick.volumeRatio),
      reason: bonusReason(pick),
      summary: bonusAi?.summary ?? null,
      why: bonusAi?.why ?? null,
      reasonChart: bonusAi?.reasonChart ?? null,
      reasonNews: bonusAi?.reasonNews ?? null,
      reasonFlow: bonusAi?.reasonFlow ?? null,
      buyWindow: hourly.buyWindow,
      sellWindow: hourly.sellWindow,
      news: newsWithKo(pick.ticker),
    };
  }

  const record: DailyRecord = {
    recDate,
    sessionDate,
    generatedAt: new Date().toISOString(),
    aiStatus,
    market: { regime: market.regime, qqqClose: round(market.qqqClose), qqqMa20: round(market.qqqMa20) },
    sectorFlows: sectorFlows.map((f) => ({
      ...f,
      ret5dPct: round(f.ret5dPct),
      volumeChangePct: round(f.volumeChangePct),
    })),
    picks,
    topPickReason,
    sectorBonus,
  };
  await writeRecord(record, base);

  const note = aiStatus === "failed" ? " (AI 근거 생성 실패, 규칙 기반 대체)" : "";
  const translated = translations.size > 0 ? ` 뉴스 번역 ${translations.size}건.` : "";
  const issues = problems.length > 0 ? ` [${problems.join(" / ")}]` : "";
  return {
    status: "success",
    message: `${recDate} 추천 생성: ${picks.map((p) => p.ticker).join(", ")}${note}.${translated}${issues} ${judged}`.trim(),
    recDate,
  };
}

/**
 * F5: fill `result` for picks whose next trading session has closed,
 * record the random baseline for that session and mark holidays in between.
 */
async function judgePrevious(
  bars: Map<string, DailyBar[]>,
  sessionDates: string[],
  base: string,
  log: Log,
): Promise<string> {
  const records = await readAllRecords(base);
  const baselines = new Set((await readBaselines(base)).map((b) => b.sessionDate));
  let judgedCount = 0;

  for (const record of records) {
    if (record.picks.every((p) => p.result !== null)) continue;
    const target = sessionDates.find((d) => d > record.sessionDate);
    if (!target) continue; // next session not closed yet

    let changed = false;
    const picks = record.picks.map((p) => {
      if (p.result) return p;
      const bar = (bars.get(p.ticker) ?? []).find((b) => b.date === target);
      if (!bar) return p;
      changed = true;
      judgedCount++;
      return {
        ...p,
        result: {
          sessionDate: target,
          open: round(bar.open, 4),
          close: round(bar.close, 4),
          returnPct: round(returnPct(bar.open, bar.close)),
          isHit: isHit(bar.open, bar.close),
          judgedAt: new Date().toISOString(),
        },
      };
    });
    if (changed) await writeRecord({ ...record, picks }, base);

    if (!baselines.has(target)) {
      const day = NASDAQ100.flatMap((s) => (bars.get(s.ticker) ?? []).filter((b) => b.date === target));
      const { ratio, sampleCount } = hitRatio(day);
      await upsertBaseline(
        { sessionDate: target, hitRatioAll: ratio === null ? null : round(ratio, 4), sampleCount, marketClosed: false },
        base,
      );
      baselines.add(target);
    }
    for (const holiday of weekdaysBetween(record.sessionDate, target)) {
      if (baselines.has(holiday)) continue;
      await upsertBaseline({ sessionDate: holiday, hitRatioAll: null, sampleCount: 0, marketClosed: true }, base);
      baselines.add(holiday);
      log(`휴장일 기록: ${holiday}`);
    }
  }
  return judgedCount > 0 ? `적중 판정 ${judgedCount}건.` : "";
}
