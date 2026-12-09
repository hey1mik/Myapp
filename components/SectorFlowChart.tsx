// Horizontal bar chart of 5-day sector returns (plain HTML/CSS so labels never overlap on mobile).
import type { SectorFlow } from "@/lib/store/schema";

export function SectorFlowChart({ flows }: { flows: SectorFlow[] }) {
  const data = [...flows].sort((a, b) => b.ret5dPct - a.ret5dPct);
  if (data.length === 0) {
    return <p className="text-sm text-gray-500">업종 데이터가 없습니다.</p>;
  }
  const maxAbs = Math.max(...data.map((d) => Math.abs(d.ret5dPct)), 0.01);
  const hasNegative = data.some((d) => d.ret5dPct < 0);
  const hasPositive = data.some((d) => d.ret5dPct > 0);
  // zero line position (%) inside the bar area
  const zero = hasNegative && hasPositive ? 50 : hasNegative ? 100 : 0;
  const span = hasNegative && hasPositive ? 50 : 100;

  return (
    <ul className="tabular space-y-1.5 text-xs sm:text-sm">
      {data.map((d) => {
        const width = (Math.abs(d.ret5dPct) / maxAbs) * span;
        const left = d.ret5dPct >= 0 ? zero : zero - width;
        return (
          <li key={d.etf} className="flex items-center gap-2">
            <span className="w-32 shrink-0 truncate text-gray-700">
              {d.sectorName} <span className="text-gray-400">{d.etf}</span>
            </span>
            <span className="relative h-4 flex-1">
              <span className="absolute inset-y-0 w-px bg-gray-300" style={{ left: `${zero}%` }} />
              <span
                className={`absolute inset-y-0 rounded-sm ${d.inflow ? "bg-navy-700" : "bg-gray-300"}`}
                style={{ left: `${left}%`, width: `${Math.max(width, 0.5)}%` }}
                title={`거래량 변화 ${d.volumeChangePct.toFixed(1)}%`}
              />
            </span>
            <span className={`w-14 shrink-0 text-right ${d.ret5dPct > 0 ? "text-rise" : d.ret5dPct < 0 ? "text-fall" : ""}`}>
              {d.ret5dPct > 0 ? "+" : ""}
              {d.ret5dPct.toFixed(2)}%
            </span>
          </li>
        );
      })}
    </ul>
  );
}
