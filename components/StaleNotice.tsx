"use client";

// Shows the "not generated yet" notice when the latest recommendation is not today's (KST).
// Runs in the browser because the page itself is prerendered at deploy time.
import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const kstToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

export function StaleNotice({ recDate }: { recDate: string }) {
  const today = useSyncExternalStore(subscribe, kstToday, () => recDate);
  if (today === recDate) return null;
  return (
    <p className="rounded border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
      아직 오늘의 추천이 생성되지 않았습니다. 매일 오전 6시 30분에 생성됩니다.{" "}
      <a href="#picks" className="font-medium text-navy-700 underline">
        가장 최근 추천 ({recDate})
      </a>
    </p>
  );
}
