"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "오늘의 추천" },
  { href: "/history", label: "적중 기록" },
] as const;

/** Tab menu. `pathname` null = no active tab (prerendered shell). */
export function TopNav({ pathname }: { pathname: string | null }) {
  return (
    <nav className="flex gap-1 text-sm">
      {TABS.map((tab) => {
        const active =
          pathname !== null &&
          (tab.href === "/" ? pathname === "/" || pathname.startsWith("/stock") : pathname.startsWith(tab.href));
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`rounded px-3 py-1.5 ${
              active ? "bg-navy-700 font-semibold text-white" : "text-gray-700 hover:bg-navy-50"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Highlights the current tab; must be rendered inside <Suspense>. */
export function ActiveTopNav() {
  return <TopNav pathname={usePathname()} />;
}
