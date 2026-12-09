// Screen 1: 오늘의 추천
import Link from "next/link";
import { SectorFlowChart } from "@/components/SectorFlowChart";
import { StaleNotice } from "@/components/StaleNotice";
import { BONUS_MAX_RSI } from "@/lib/calc/bonus";
import { formatKst } from "@/lib/calc/time";
import { sectorName } from "@/lib/data/universe";
import { getLastJobRun, getLatestRecord } from "@/lib/store/queries";
import type { DailyRecord, Pick, SectorBonus } from "@/lib/store/schema";
import { fmtPct, fmtPrice, fmtRatio, regimeLabel, signColor, streakLabel } from "@/lib/view/format";

export default async function HomePage() {
  const [record, lastRun] = await Promise.all([getLatestRecord(), getLastJobRun()]);

  return (
    <div className="space-y-5">
      {lastRun?.status === "failed" && (
        <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          추천 생성에 실패했습니다: {lastRun.message ?? "알 수 없는 오류"} ({formatKst(lastRun.startedAt)})
        </p>
      )}

      {record ? (
        <RecordView record={record} />
      ) : (
        <p className="rounded border border-gray-200 px-4 py-10 text-center text-gray-600">
          아직 오늘의 추천이 생성되지 않았습니다. 매일 오전 6시 30분에 생성됩니다.
        </p>
      )}
    </div>
  );
}

function RecordView({ record }: { record: DailyRecord }) {
  const { market } = record;
  const down = market.regime === "down";
  const bonus = record.sectorBonus ?? null;
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-6">
    <div className="space-y-5">
      <StaleNotice recDate={record.recDate} />

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
          <span className="tabular">
            기준 거래일 {record.sessionDate} (미국) · 생성 {formatKst(record.generatedAt)} (한국)
          </span>
          {record.aiStatus === "failed" && (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
              AI 근거 생성 실패
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span
            className={`rounded px-2.5 py-1 text-sm font-semibold text-white ${down ? "bg-fall" : "bg-rise"}`}
          >
            {regimeLabel(market.regime)} · {down ? "5일 이상 연속 하락" : "3일 이상 연속 상승"} 종목 우선
          </span>
          <span className="tabular text-xs text-gray-500">
            QQQ 종가 {fmtPrice(market.qqqClose)} / 20일 평균 {fmtPrice(market.qqqMa20)}
          </span>
        </div>
      </section>

      <section className="rounded border border-gray-200 p-4">
        <h2 className="mb-1 text-sm font-semibold text-gray-800">업종 자금 흐름 (최근 5거래일 수익률)</h2>
        <p className="mb-2 text-xs text-gray-500">진한 막대: 자금 유입 (5일 수익률과 거래량 모두 증가)</p>
        <SectorFlowChart flows={record.sectorFlows} />
      </section>

      {bonus && (
        <div className="lg:hidden">
          <SectorBonusCard bonus={bonus} />
        </div>
      )}

      <section id="picks" className="space-y-3">
        <h2 className="text-sm font-semibold text-gray-800">추천 5종목 ({record.recDate})</h2>
        {record.picks.map((p) => (
          <PickCard key={p.ticker} pick={p} recDate={record.recDate} />
        ))}
      </section>

      {record.picks[0] && (
        <TopPick pick={record.picks[0]} reason={record.topPickReason ?? null} recDate={record.recDate} />
      )}
    </div>

    {bonus && (
      <aside className="hidden lg:sticky lg:top-20 lg:block">
        <SectorBonusCard bonus={bonus} />
      </aside>
    )}
    </div>
  );
}

/** 번외편: one stock from the strongest-flow sector, chosen with the up-market rules. */
function SectorBonusCard({ bonus: b }: { bonus: SectorBonus }) {
  return (
    <section className="rounded-lg border border-dashed border-rise/60 bg-red-50/40 p-4">
      <p className="text-xs font-semibold text-rise">번외편 · 업종 자금 흐름 1위</p>
      <p className="mt-1 text-sm text-gray-800">
        {b.sectorName} <span className="text-gray-500">{b.etf}</span>{" "}
        <span className={`tabular font-medium ${signColor(b.ret5dPct)}`}>{fmtPct(b.ret5dPct, 2)}</span>
        <span className="text-xs text-gray-500"> (5일)</span>
        {b.inflow && (
          <span className="ml-1 rounded bg-navy-50 px-1.5 py-0.5 text-xs text-navy-700">자금 유입</span>
        )}
      </p>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-2">
        <span className="text-xl font-bold">{b.ticker}</span>
        <span className="text-sm text-gray-700">{b.name}</span>
      </div>
      <dl className="tabular mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-sm whitespace-nowrap">
        <Stat label="전일 종가" value={`$${fmtPrice(b.prevClose)}`} />
        <Stat label="RSI" value={b.rsi.toFixed(1)} />
        <Stat label="거래량 비율" value={fmtRatio(b.volumeRatio)} />
      </dl>
      <p className="mt-1 text-xs text-gray-500">{b.reason}</p>

      {b.summary && <p className="mt-3 font-medium text-gray-900">{b.summary}</p>}
      {b.why && (
        <div className="mt-2 rounded bg-white/70 p-2.5">
          <p className="text-xs font-semibold text-rise">이 업종에서 가장 추천하는 이유</p>
          <p className="mt-1 text-sm leading-relaxed text-gray-800">{b.why}</p>
        </div>
      )}

      {b.reasonChart && (
        <ul className="mt-3 space-y-1 text-sm text-gray-700">
          <Reason label="차트" text={b.reasonChart} />
          {b.reasonNews && <Reason label="뉴스" text={b.reasonNews} />}
          {b.reasonFlow && <Reason label="자금흐름" text={b.reasonFlow} />}
        </ul>
      )}

      {b.buyWindow && b.sellWindow && (
        <p className="tabular mt-3 text-sm text-navy-700">
          유리한 매수 {b.buyWindow} · 유리한 매도 {b.sellWindow} (한국 시간)
        </p>
      )}

      {b.news && b.news.length > 0 && (
        <div className="mt-3 border-t border-red-100 pt-2">
          <p className="text-xs font-semibold text-gray-600">관련 뉴스</p>
          <ul className="mt-1 space-y-1">
            {b.news.slice(0, 3).map((n) => (
              <li key={n.url} className="text-sm leading-snug">
                <a href={n.url} target="_blank" rel="noopener noreferrer" className="text-navy-700 hover:underline">
                  {n.headlineKo ?? n.headline}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-3 text-xs leading-relaxed text-gray-500">
        시장 상태와 관계없이 상승장 조건(3일 이상 연속 상승 우선)으로 고른 참고용 종목입니다. 과열을 피하려고
        RSI {BONUS_MAX_RSI} 이상 종목은 제외합니다. 적중률 집계에는 포함되지 않습니다.
      </p>
    </section>
  );
}

/** Bottom of screen 1: the single most recommended stock (rank 1) and why. */
function TopPick({ pick: p, reason, recDate }: { pick: Pick; reason: string | null; recDate: string }) {
  return (
    <section className="rounded-lg border-2 border-navy-600 bg-navy-50 p-4">
      <h2 className="text-sm font-semibold text-navy-700">오늘 가장 추천하는 종목</h2>
      <Link
        href={`/stock/${p.ticker}?date=${recDate}`}
        className="mt-2 flex flex-wrap items-baseline gap-x-2 hover:underline"
      >
        <span className="text-2xl font-bold text-navy-800">{p.ticker}</span>
        <span className="text-sm text-gray-700">{p.name}</span>
        <span className="text-xs text-gray-500">{sectorName(p.sectorEtf)}</span>
      </Link>
      <p className="mt-2 leading-relaxed text-gray-800">
        {reason ?? "AI 해석이 없어 지표 점수가 가장 높은 1위 종목을 보여 드립니다."}
      </p>
      {p.buyWindow && p.sellWindow && (
        <p className="tabular mt-2 text-sm text-navy-700">
          유리한 매수 {p.buyWindow} · 유리한 매도 {p.sellWindow} (한국 시간)
        </p>
      )}
    </section>
  );
}

function PickCard({ pick: p, recDate }: { pick: Pick; recDate: string }) {
  const streak = p.priorityGroup === 1 ? streakLabel(p.streakType, p.streakDays) : null;
  return (
    <Link
      href={`/stock/${p.ticker}?date=${recDate}`}
      className="block rounded border border-gray-200 p-4 transition hover:border-navy-600 hover:shadow-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="text-lg font-bold text-navy-700">{p.rank}</span>
          <span className="text-lg font-bold">{p.ticker}</span>
          <span className="truncate text-sm text-gray-700">{p.name}</span>
          <span className="text-xs text-gray-500">{sectorName(p.sectorEtf)}</span>
        </div>
        {streak && (
          <span
            className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${
              p.streakType === "down" ? "bg-blue-50 text-fall" : "bg-red-50 text-rise"
            }`}
          >
            {streak}
          </span>
        )}
      </div>

      <dl className="tabular mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        <Stat label="전일 종가" value={`$${fmtPrice(p.prevClose)}`} />
        <Stat label="20일 고점 대비" value={fmtPct(-p.drawdownPct)} />
        <Stat label="RSI" value={p.rsi.toFixed(1)} />
        <Stat label="거래량 비율" value={fmtRatio(p.volumeRatio)} />
      </dl>

      {p.summary && <p className="mt-3 font-medium text-gray-900">{p.summary}</p>}

      <ul className="mt-2 space-y-1 text-sm text-gray-700">
        <Reason label="차트" text={p.reasonChart} />
        {p.reasonNews && <Reason label="뉴스" text={p.reasonNews} />}
        {p.reasonFlow && <Reason label="자금흐름" text={p.reasonFlow} />}
      </ul>

      {p.buyWindow && p.sellWindow && (
        <p className="tabular mt-3 text-sm text-navy-700">
          유리한 매수 {p.buyWindow} · 유리한 매도 {p.sellWindow} (한국 시간)
        </p>
      )}
    </Link>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-1.5">
      <dt className="text-gray-500">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function Reason({ label, text }: { label: string; text: string }) {
  return (
    <li className="flex gap-2">
      <span className="mt-0.5 w-16 shrink-0 rounded bg-navy-50 px-1.5 py-0.5 text-center text-xs text-navy-700">
        {label}
      </span>
      <span>{text}</span>
    </li>
  );
}
