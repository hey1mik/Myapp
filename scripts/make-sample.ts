// Writes deterministic example data to data/sample/ for screen development (PRD stage 2).
// No network, no API keys. View with: HISTORY_DIR=data/sample npm run dev
import { rm } from "node:fs/promises";
import path from "node:path";
import { NASDAQ100, SECTORS } from "@/lib/data/universe";
import { appendJobRun, upsertBaseline, writeRecord } from "@/lib/store/files";
import type { DailyRecord, Pick } from "@/lib/store/schema";

const BASE = path.resolve("data/sample");

// Small deterministic random generator so the sample is stable between runs.
let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const r2 = (x: number) => Math.round(x * 100) / 100;

const SLOTS = ["23:30~00:30", "00:30~01:30", "01:30~02:30", "02:30~03:30", "03:30~04:30", "04:30~05:30", "05:30~06:00"];

function makePick(rank: number, ticker: string, regime: "up" | "down", withResult: string | null): Pick {
  const info = NASDAQ100.find((s) => s.ticker === ticker)!;
  const group = rank <= 3 ? 1 : rank === 4 ? 2 : 3;
  const days = regime === "down" ? 5 + Math.floor(rand() * 4) : 3 + Math.floor(rand() * 3);
  const drawdown = r2(4 + rand() * 12);
  const rsi = r2(22 + rand() * 20);
  const vol = r2(0.8 + rand() * 1.2);
  const prof = SLOTS.map((kstHour, slot) => ({ slot, kstHour, avgCumReturnPct: r2((rand() - 0.5) * 1.2) }));
  const min = prof.reduce((a, b) => (b.avgCumReturnPct < a.avgCumReturnPct ? b : a));
  const max = prof.reduce((a, b) => (b.avgCumReturnPct > a.avgCumReturnPct ? b : a));
  const open = r2(50 + rand() * 400);
  const ret = r2((rand() - 0.35) * 5);
  const streakType = group === 1 ? (regime === "down" ? "down" : "up") : "down";
  return {
    rank,
    ticker,
    name: info.name,
    sectorEtf: info.sectorEtf,
    prevClose: open,
    priorityGroup: group as 1 | 2 | 3,
    streakType,
    streakDays: group === 1 ? days : 1,
    streakReturnPct: streakType === "down" ? -drawdown : r2(2 + rand() * 4),
    drawdownPct: drawdown,
    rsi,
    volumeRatio: vol,
    signalMet: group === 2,
    reasonChart: `${regime === "down" ? "하락장" : "상승장"}에서 ${days}일 연속 ${streakType === "down" ? "하락" : "상승"}했고 20일 고점 대비 ${drawdown}% 내려와 RSI ${rsi}로 과매도 구간에 가깝습니다.`,
    reasonNews: rank % 2 === 0 ? "관련 뉴스 없음" : `${info.name}의 신제품 발표 소식이 이어지며 관심이 늘었다는 보도가 있습니다.`,
    reasonFlow: `${SECTORS.find((s) => s.etf === info.sectorEtf)?.sectorName ?? info.sectorEtf} 업종 ETF의 5일 수익률과 거래량이 함께 늘어 자금 유입 흐름입니다.`,
    summary: `(예시) ${days}일 조정 후 단기 반등을 노려볼 만한 ${info.name}`,
    buyWindow: min.kstHour,
    sellWindow: max.kstHour,
    hourlyProfile: prof,
    news:
      rank % 2 === 0
        ? []
        : [
            {
              headline: `(Sample) ${info.name} unveils new product line`,
              summary: "Example summary for screen development.",
              headlineKo: `(예시) ${info.name}, 새 제품군 공개`,
              summaryKo: "화면 개발용 예시 요약입니다. 실제 기사에서는 AI가 옮긴 한국어 요약이 이 자리에 나옵니다.",
              url: `https://example.com/news/${ticker.toLowerCase()}-1`,
              source: "Example Wire",
              publishedAt: "2026-12-08T13:05:00.000Z",
            },
            {
              headline: `(Sample) Analysts discuss ${info.name} outlook`,
              summary: null,
              url: `https://example.com/news/${ticker.toLowerCase()}-2`,
              source: "Example Times",
              publishedAt: "2026-12-07T20:40:00.000Z",
            },
          ],
    result: withResult
      ? {
          sessionDate: withResult,
          open,
          close: r2(open * (1 + ret / 100)),
          returnPct: ret,
          isHit: ret >= 1,
          judgedAt: "2026-12-09T21:31:00.000Z",
        }
      : null,
  };
}

async function main() {
  await rm(BASE, { recursive: true, force: true });
  // US sessions (Dec 2026); 2026-11-26 Thanksgiving is closed.
  const sessions = ["2026-11-20", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-27", "2026-11-30",
    "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08"];
  const tickers = NASDAQ100.map((s) => s.ticker);

  for (let i = 0; i < sessions.length; i++) {
    const sessionDate = sessions[i];
    const judgedOn = sessions[i + 1] ?? null; // last one is not judged yet
    const recDate = addKstDay(sessionDate);
    const regime = i % 3 === 0 ? "up" : "down";
    const qqqMa20 = r2(645 + rand() * 10);
    const qqqClose = r2(regime === "up" ? qqqMa20 + 1 + rand() * 8 : qqqMa20 - 1 - rand() * 8);
    const picks = Array.from({ length: 5 }, (_, k) =>
      makePick(k + 1, tickers[Math.floor(rand() * tickers.length)], regime, judgedOn),
    );
    // avoid duplicate tickers in one day
    const seen = new Set<string>();
    const unique = picks.filter((p) => (seen.has(p.ticker) ? false : (seen.add(p.ticker), true)));
    while (unique.length < 5) {
      const t = tickers.find((x) => !seen.has(x))!;
      seen.add(t);
      unique.push(makePick(unique.length + 1, t, regime, judgedOn));
    }
    const record: DailyRecord = {
      recDate,
      sessionDate,
      generatedAt: `${sessionDate}T21:34:00.000Z`,
      aiStatus: i === 6 ? "failed" : "ok",
      market: { regime, qqqClose, qqqMa20 },
      sectorFlows: SECTORS.map((s) => {
        const ret5dPct = r2((rand() - 0.45) * 6);
        const volumeChangePct = r2((rand() - 0.5) * 40);
        return { etf: s.etf, sectorName: s.sectorName, ret5dPct, volumeChangePct, inflow: ret5dPct > 0 && volumeChangePct > 0 };
      }),
      picks: unique.map((p, k) => ({ ...p, rank: k + 1 })),
      topPickReason: `(예시) ${unique[0].name}은(는) 5종목 중 연속 하락 기간이 길고 RSI가 낮아 반등 여지가 가장 크다고 봤습니다. 업종 자금 흐름도 나머지 종목보다 양호합니다.`,
    };
    // 업종 번외 추천 (fixed numbers so the random sequence above stays the same)
    const topSector = [...record.sectorFlows].sort(
      (a, b) => Number(b.inflow) - Number(a.inflow) || b.ret5dPct - a.ret5dPct,
    ).find((s) => NASDAQ100.some((x) => x.sectorEtf === s.etf && !seen.has(x.ticker)));
    const bonusStock = topSector && NASDAQ100.find((x) => x.sectorEtf === topSector.etf && !seen.has(x.ticker));
    record.sectorBonus =
      topSector && bonusStock
        ? {
            ...topSector,
            ticker: bonusStock.ticker,
            name: bonusStock.name,
            prevClose: 123.45,
            streakType: "up",
            streakDays: 3,
            streakReturnPct: 4.2,
            rsi: 61.3,
            volumeRatio: 1.32,
            reason: "3일 연속 상승(+4.2%), RSI 61, 거래량 1.32배",
            summary: `(예시) 자금이 몰리는 ${topSector.sectorName} 업종에서 상승 흐름을 이어가는 ${bonusStock.name}`,
            why: `(예시) ${topSector.sectorName} 업종에 자금이 들어오는 가운데 3일 연속 상승하며 업종 내 상승 점수가 가장 높습니다. 거래량도 평소의 1.32배로 늘어 매수세가 확인됩니다.`,
            reasonChart: "(예시) 3일 연속 상승해 4.2% 올랐고 RSI 61로 과열 전 구간입니다.",
            reasonNews: "관련 뉴스 없음",
            reasonFlow: `(예시) ${topSector.sectorName} ETF의 5일 수익률이 업종 중 가장 높습니다.`,
            buyWindow: "23:30~00:30",
            sellWindow: "04:30~05:30",
            news: [
              {
                headline: `(Sample) ${bonusStock.name} raises guidance`,
                summary: null,
                headlineKo: `(예시) ${bonusStock.name}, 실적 전망 상향`,
                summaryKo: null,
                url: `https://example.com/news/${bonusStock.ticker.toLowerCase()}-bonus`,
                source: "Example Wire",
                publishedAt: "2026-12-08T14:00:00.000Z",
              },
            ],
          }
        : null;
    if (record.aiStatus === "failed") {
      record.topPickReason = null;
      record.picks = record.picks.map((p) => ({
        ...p,
        reasonChart: `${p.streakDays}일 연속 하락, 20일 고점 대비 ${p.drawdownPct}% 하락, RSI ${Math.round(p.rsi)}`,
        reasonNews: null,
        reasonFlow: null,
        summary: null,
      }));
    }
    await writeRecord(record, BASE);
    if (judgedOn) {
      await upsertBaseline({ sessionDate: judgedOn, hitRatioAll: r2(0.1 + rand() * 0.3), sampleCount: 101, marketClosed: false }, BASE);
    }
  }
  await upsertBaseline({ sessionDate: "2026-11-26", hitRatioAll: null, sampleCount: 0, marketClosed: true }, BASE);
  await appendJobRun(
    { startedAt: "2026-12-08T21:30:05.000Z", finishedAt: "2026-12-08T21:34:00.000Z", status: "success", message: "예시 데이터" },
    BASE,
  );
  console.log(`sample data written to ${BASE}`);
}

/** Korean date of the 06:30 KST run that follows a US session. */
function addKstDay(usDate: string): string {
  const d = new Date(`${usDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
