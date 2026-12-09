"use client";

import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { HourlyProfile } from "@/lib/store/schema";

export function HourlyChart({
  profile,
  buyWindow,
  sellWindow,
}: {
  profile: HourlyProfile[];
  buyWindow: string | null;
  sellWindow: string | null;
}) {
  if (profile.length === 0) {
    return <p className="text-sm text-gray-500">시간대 데이터가 없습니다.</p>;
  }
  const data = profile.map((p) => ({ ...p, start: p.kstHour.split("~")[0] }));
  return (
    <div className="h-60">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
          <CartesianGrid vertical={false} stroke="#eef0f3" />
          <XAxis dataKey="start" tick={{ fontSize: 11 }} tickLine={false} />
          <YAxis
            tick={{ fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => `${v.toFixed(1)}%`}
          />
          <ReferenceLine y={0} stroke="#9ca3af" />
          <Tooltip
            formatter={(v: unknown) => [`${Number(v).toFixed(2)}%`, "시가 대비 평균 누적 수익률"]}
            labelFormatter={(_label: unknown, payload: readonly { payload?: { kstHour?: string } }[]) =>
              `${payload?.[0]?.payload?.kstHour ?? ""} (한국 시간)`
            }
          />
          <Bar dataKey="avgCumReturnPct" isAnimationActive={false}>
            {data.map((d) => (
              <Cell
                key={d.slot}
                fill={d.kstHour === buyWindow ? "#1e5fd8" : d.kstHour === sellWindow ? "#15803d" : "#c7ccd6"}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
