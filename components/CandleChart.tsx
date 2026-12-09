"use client";

// Screen 2 chart: daily candles + 20-day MA + volume bars (lightweight-charts).
import {
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  LineSeries,
  type IChartApi,
} from "lightweight-charts";
import { useCallback, useEffect, useRef, useState } from "react";

interface Candle {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ma20: number | null;
}

const RISE = "#d32f2f";
const FALL = "#1e5fd8";

export function CandleChart({ ticker }: { ticker: string }) {
  const [candles, setCandles] = useState<Candle[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/chart/${ticker}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: { candles: Candle[] }) => {
        if (!cancelled) setCandles(data.candles);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [ticker, attempt]);

  const retry = useCallback(() => {
    setError(false);
    setCandles(null);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!candles || !box.current) return;
    const chart: IChartApi = createChart(box.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "#ffffff" }, textColor: "#374151", fontSize: 11 },
      grid: { vertLines: { color: "#f1f3f6" }, horzLines: { color: "#f1f3f6" } },
      rightPriceScale: { borderColor: "#e5e7eb" },
      timeScale: { borderColor: "#e5e7eb" },
      handleScroll: false,
      handleScale: false,
    });
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: RISE,
      downColor: FALL,
      borderUpColor: RISE,
      borderDownColor: FALL,
      wickUpColor: RISE,
      wickDownColor: FALL,
    });
    candleSeries.setData(candles.map((c) => ({ time: c.date, open: c.open, high: c.high, low: c.low, close: c.close })));
    candleSeries.priceScale().applyOptions({ scaleMargins: { top: 0.05, bottom: 0.28 } });

    const maSeries = chart.addSeries(LineSeries, {
      color: "#22326a",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    maSeries.setData(candles.filter((c) => c.ma20 !== null).map((c) => ({ time: c.date, value: c.ma20 as number })));

    const volSeries = chart.addSeries(HistogramSeries, {
      priceScaleId: "volume",
      priceFormat: { type: "volume" },
      priceLineVisible: false,
      lastValueVisible: false,
    });
    volSeries.priceScale().applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });
    volSeries.setData(
      candles.map((c) => ({
        time: c.date,
        value: c.volume,
        color: c.close >= c.open ? "rgba(211,47,47,0.45)" : "rgba(30,95,216,0.45)",
      })),
    );
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [candles]);

  if (error) {
    return (
      <div className="flex h-72 flex-col items-center justify-center gap-3 rounded border border-gray-200 text-sm text-gray-600">
        차트 데이터를 불러오지 못했습니다.
        <button onClick={retry} className="rounded bg-navy-700 px-3 py-1.5 text-white">
          다시 시도
        </button>
      </div>
    );
  }

  return (
    <div className="relative h-72 rounded border border-gray-200 sm:h-80">
      {!candles && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-gray-500">
          차트를 불러오는 중…
        </div>
      )}
      <div ref={box} className="h-full w-full" />
      <div className="pointer-events-none absolute top-1 left-2 flex gap-3 text-xs text-gray-600">
        <span>일봉 1개월</span>
        <span className="text-navy-700">— 20일 이동평균</span>
      </div>
    </div>
  );
}
