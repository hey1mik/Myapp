import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActiveTopNav, TopNav } from "@/components/TopNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rebound Pick",
  description: "나스닥100 데이트레이딩 추천 5종목과 근거",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body className="min-h-screen bg-white">
        <header className="sticky top-0 z-20 border-b border-gray-200 bg-white">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
            <Link href="/" className="text-lg font-bold text-navy-800">
              Rebound Pick
            </Link>
            <Suspense fallback={<TopNav pathname={null} />}>
              <ActiveTopNav />
            </Suspense>
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 pt-5 pb-20">{children}</main>
        <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-gray-200 bg-white/95 py-2 text-center text-xs text-gray-600">
          투자 판단 보조용이며 수익을 보장하지 않습니다.
        </footer>
      </body>
    </html>
  );
}
