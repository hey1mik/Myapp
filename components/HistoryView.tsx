"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmtPct, fmtPrice, signColor } from "@/lib/view/format";
import { filterPeriod, summarize, type HistoryDay } from "@/lib/view/history";

const PERIODS = [
  { label: "최근 30일", days: 30 },
  { label: "최근 90일", days: 90 },
  { label: "전체", days: null },
] as const;
const TARGET = 0.8;

/** "2026-12-04" on desktop, "12-04" on mobile. */
function ShortDate({ date }: { date: string }) {
  return (
    <>
      <span className="sm:hidden">{date.slice(5)}</span>
      <span className="hidden sm:inline">{date}</span>
    </>
  );
}

const pct0 =(r: number | null) => (r === null ? "-" : `${Math.round(r * 100)}%`);

export function HistoryView({ days }: { days: HistoryDay[] }) {
  const [period, setPeriod] = useState<number | null>(30);
  const shown = filterPeriod(days, period);
  const s = summarize(shown);

  const chartData = shown
    .filter((d) => d.kind === "judged")
    .map((d) => ({
      date: d.sessionDate.slice(5),
      hit: Math.round(d.hitRate * 1000) / 10,
      base: d.baseline === null ? null : Math.round(d.baseline * 1000) / 10,
    }))
    .reverse();

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded border border-gray-200 p-4">
          <div className="text-xs text-gray-500">누적 추천 적중률</div>
          <div className="tabular mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-navy-700">{pct0(s.hitRate)}</span>
            <span className="text-xs text-gray-500">목표 80%</span>
          </div>
          <div className="relative mt-2 h-2 rounded bg-gray-100">
            <div
              className="h-2 rounded bg-navy-700"
              style={{ width: `${Math.min(100, (s.hitRate ?? 0) * 100)}%` }}
            />
            <div className="absolute top-[-3px] h-3.5 w-0.5 bg-gray-500" style={{ left: `${TARGET * 100}%` }} />
          </div>
        </div>
        <div className="rounded border border-gray-200 p-4">
          <div className="text-xs text-gray-500">누적 무작위 기대 적중률</div>
          <div className="tabular mt-1 text-2xl font-bold text-gray-800">{pct0(s.baselineRate)}</div>
        </div>
        <div className="rounded border border-gray-200 p-4">
          <div className="text-xs text-gray-500">판정 일수 / 총 판정 종목 수</div>
          <div className="tabular mt-1 text-2xl font-bold text-gray-800">
            {s.dayCount}일 / {s.pickCount}종목
          </div>
        </div>
      </section>

      <section className="rounded border border-gray-200 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-gray-800">적중률 추이</h2>
          <div className="flex gap-1">
            {PERIODS.map((p) => (
              <button
                key={p.label}
                onClick={() => setPeriod(p.days)}
                className={`rounded px-1.5 sm:px-3 py-1 text-xs ${
                  period === p.days ? "bg-navy-700 text-white" : "border border-gray-300 text-gray-700"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
              <CartesianGrid stroke="#eef0f3" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} tickLine={false} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} tickFormatter={(v: number) => `${v}%`} />
              <Tooltip formatter={(v: unknown) => `${v}%`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <ReferenceLine
                y={TARGET * 100}
                stroke="#6b7280"
                strokeDasharray="4 4"
                label={{ value: "목표 80%", position: "insideTopRight", fontSize: 11, fill: "#6b7280" }}
              />
              <Line name="추천 적중률" dataKey="hit" stroke="#22326a" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
              <Line
                name="무작위 기대 적중률"
                dataKey="base"
                stroke="#9ca3af"
                strokeWidth={2}
                dot={{ r: 2 }}
                connectNulls
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="overflow-x-auto rounded border border-gray-200">
        <table className="tabular w-full text-xs sm:text-sm">
          <thead className="bg-gray-50 text-xs text-gray-600">
            <tr>
              <th className="px-1.5 sm:px-3 py-2 text-left font-medium">거래일</th>
              <th className="px-1.5 sm:px-3 py-2 text-left font-medium">티커</th>
              <th className="px-1.5 sm:px-3 py-2 text-right font-medium">시가</th>
              <th className="px-1.5 sm:px-3 py-2 text-right font-medium">종가</th>
              <th className="px-1.5 sm:px-3 py-2 text-right font-medium">수익률</th>
              <th className="px-1.5 sm:px-3 py-2 text-center font-medium">적중</th>
              <th className="px-1.5 sm:px-3 py-2 text-right font-medium">
                <span className="sm:hidden">무작위</span>
                <span className="hidden sm:inline">그날 무작위</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((d) =>
              d.kind === "closed" ? (
                <tr key={d.sessionDate} className="border-t border-gray-100 text-gray-500">
                  <td className="px-1.5 sm:px-3 py-2">
                    <ShortDate date={d.sessionDate} />
                  </td>
                  <td colSpan={6} className="px-1.5 sm:px-3 py-2 text-center">
                    휴장
                  </td>
                </tr>
              ) : (
                <Fragment key={d.sessionDate}>
                  {d.picks.map((p, i) => (
                    <tr key={p.ticker} className={i === 0 ? "border-t border-gray-200" : ""}>
                      {i === 0 && (
                        <td rowSpan={d.picks.length} className="px-1.5 sm:px-3 py-2 align-top font-medium">
                          <ShortDate date={d.sessionDate} />
                        </td>
                      )}
                      <td className="px-1.5 sm:px-3 py-1.5">
                        <Link href={`/stock/${p.ticker}?date=${p.recDate}`} className="font-medium text-navy-700 hover:underline">
                          {p.ticker}
                        </Link>
                      </td>
                      <td className="px-1.5 sm:px-3 py-1.5 text-right">{fmtPrice(p.open)}</td>
                      <td className="px-1.5 sm:px-3 py-1.5 text-right">{fmtPrice(p.close)}</td>
                      <td className={`px-1.5 sm:px-3 py-1.5 text-right ${signColor(p.returnPct)}`}>{fmtPct(p.returnPct, 2)}</td>
                      <td className="px-1.5 sm:px-3 py-1.5 text-center">
                        {p.isHit ? <span className="text-rise">✓</span> : <span className="text-gray-400">✗</span>}
                      </td>
                      {i === 0 && (
                        <td rowSpan={d.picks.length} className="px-1.5 sm:px-3 py-2 text-right align-top">
                          {pct0(d.baseline)}
                        </td>
                      )}
                    </tr>
                  ))}
                </Fragment>
              ),
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
