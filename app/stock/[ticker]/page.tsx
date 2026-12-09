// Screen 2: 종목 상세 (/stock/[ticker]?date=YYYY-MM-DD)
import Link from "next/link";
import { Suspense } from "react";
import { CandleChart } from "@/components/CandleChart";
import { HourlyChart } from "@/components/HourlyChart";
import { formatKst } from "@/lib/calc/time";
import { sectorName } from "@/lib/data/universe";
import { getLatestRecord, getRecord } from "@/lib/store/queries";
import { fmtPct, fmtPrice, fmtRatio, regimeLabel, signColor, streakLabel } from "@/lib/view/format";

export default function StockPage({ params, searchParams }: PageProps<"/stock/[ticker]">) {
  return (
    <div className="space-y-5">
      <Link href="/" className="text-sm text-navy-700 hover:underline">
        ← 오늘의 추천으로
      </Link>
      <Suspense fallback={<p className="py-10 text-center text-sm text-gray-500">불러오는 중…</p>}>
        <StockDetail params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function StockDetail({ params, searchParams }: Pick<PageProps<"/stock/[ticker]">, "params" | "searchParams">) {
  const { ticker: raw } = await params;
  const { date } = await searchParams;
  const ticker = decodeURIComponent(raw).toUpperCase();

  const record = typeof date === "string" ? await getRecord(date) : await getLatestRecord();
  const pick = record?.picks.find((p) => p.ticker === ticker);

  if (!record || !pick) {
    return (
      <div className="rounded border border-gray-200 px-4 py-10 text-center text-gray-600">
        <p>해당 추천을 찾을 수 없습니다.</p>
        <Link href="/" className="mt-3 inline-block text-sm font-medium text-navy-700 underline">
          메인으로
        </Link>
      </div>
    );
  }

  const streak = streakLabel(pick.streakType, pick.streakDays);
  const news = [...pick.news].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-2xl font-bold">{pick.ticker}</h1>
        <span className="text-gray-700">{pick.name}</span>
        <span className="text-sm text-gray-500">{sectorName(pick.sectorEtf)}</span>
        <span className="text-sm text-gray-500">
          추천 {record.recDate} · {pick.rank}위
        </span>
      </header>

      <CandleChart ticker={pick.ticker} />

      <section className="tabular grid grid-cols-2 gap-x-4 gap-y-2 rounded border border-gray-200 p-4 text-sm sm:grid-cols-3">
        <Item label="시장 상태" value={regimeLabel(record.market.regime)} />
        <Item
          label="연속 흐름"
          value={streak ? `${streak} (${fmtPct(pick.streakReturnPct)})` : "없음"}
          className={streak ? signColor(pick.streakReturnPct) : undefined}
        />
        <Item label="20일 고점 대비" value={fmtPct(-pick.drawdownPct)} />
        <Item label="RSI(14)" value={pick.rsi.toFixed(1)} />
        <Item label="거래량 비율" value={fmtRatio(pick.volumeRatio)} />
        <Item label="반등 신호 조건" value={pick.signalMet ? "충족" : "미충족"} />
        <Item label="전일 종가" value={`$${fmtPrice(pick.prevClose)}`} />
        {pick.result && (
          <Item
            label={`결과 (${pick.result.sessionDate})`}
            value={`${fmtPct(pick.result.returnPct, 2)} ${pick.result.isHit ? "적중" : "미적중"}`}
            className={signColor(pick.result.returnPct)}
          />
        )}
      </section>

      <section className="space-y-2 rounded border border-gray-200 p-4">
        <h2 className="text-sm font-semibold text-gray-800">추천 근거</h2>
        {pick.summary && <p className="font-medium">{pick.summary}</p>}
        <dl className="space-y-2 text-sm text-gray-700">
          <Reason label="차트" text={pick.reasonChart} />
          <Reason label="뉴스" text={pick.reasonNews ?? "AI 근거 생성 실패로 표시할 내용이 없습니다."} />
          <Reason label="자금흐름" text={pick.reasonFlow ?? "AI 근거 생성 실패로 표시할 내용이 없습니다."} />
        </dl>
      </section>

      <section className="rounded border border-gray-200 p-4">
        <h2 className="mb-2 text-sm font-semibold text-gray-800">관련 뉴스 (최근 3일)</h2>
        {news.length === 0 ? (
          <p className="text-sm text-gray-500">최근 3일 관련 뉴스가 없습니다.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {news.map((n) => (
              <li key={n.url} className="py-2.5">
                <a
                  href={n.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-navy-700 hover:underline"
                >
                  {n.headlineKo ?? n.headline}
                </a>
                {(n.headlineKo ? n.summaryKo : n.summary) && (
                  <p className="mt-1 text-sm leading-relaxed text-gray-700">
                    {n.headlineKo ? n.summaryKo : n.summary}
                  </p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  {n.source ?? "출처 없음"} · {formatKst(n.publishedAt)} (한국)
                  {n.headlineKo && <> · 원문: {n.headline}</>}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded border border-gray-200 p-4">
        <h2 className="text-sm font-semibold text-gray-800">시간대별 움직임 (최근 60거래일 평균, 한국 시간)</h2>
        <p className="mt-1 mb-2 text-xs text-gray-500">
          세로축: 시가 대비 평균 누적 수익률 ·{" "}
          <span className="text-fall">■ 유리한 매수 {pick.buyWindow ?? "-"}</span> ·{" "}
          <span className="text-green-700">■ 유리한 매도 {pick.sellWindow ?? "-"}</span>
        </p>
        <HourlyChart profile={pick.hourlyProfile} buyWindow={pick.buyWindow} sellWindow={pick.sellWindow} />
      </section>
    </div>
  );
}

function Item({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div>
      <div className="text-xs text-gray-500">{label}</div>
      <div className={`font-medium ${className ?? ""}`}>{value}</div>
    </div>
  );
}

function Reason({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex gap-2">
      <dt className="mt-0.5 w-16 shrink-0 rounded bg-navy-50 px-1.5 py-0.5 text-center text-xs text-navy-700">
        {label}
      </dt>
      <dd>{text}</dd>
    </div>
  );
}
