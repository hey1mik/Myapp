// F3: the only place the app calls AI (Google Gemini API, free tier).
// Picks 5 of the 10 candidates and writes Korean reasons. The response is JSON,
// validated with zod; any failure is reported to the caller, which applies the
// PRD "AI 실패 시" fallback (see fallbackPicks).
import { z } from "zod";
import type { Candidate } from "@/lib/calc/candidates";
import { round } from "@/lib/calc/indicators";
import type { Regime } from "@/lib/calc/types";
import { withRetry } from "@/lib/data/http";
import { readEnv } from "@/lib/env";

export const DEFAULT_GEMINI_MODEL = "gemini-flash-latest";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models";

export interface CandidateInput extends Candidate {
  name: string;
  sectorEtf: string;
  sectorName: string;
  news: { id: string; headline: string; summary: string | null }[];
}

export interface NewsTranslation {
  headline: string;
  summary: string | null;
}

export interface AiResult {
  picks: AiPick[];
  /** Korean news translations keyed by the news id given in the input. */
  translations: Map<string, NewsTranslation>;
}

export interface SectorInput {
  etf: string;
  sectorName: string;
  ret5dPct: number;
  volumeChangePct: number;
  inflow: boolean;
}

export interface AiPick {
  ticker: string;
  rank: number;
  reasonChart: string;
  reasonNews: string;
  reasonFlow: string;
  summary: string;
}

const responseSchema = z.object({
  picks: z.array(
    z.object({
      ticker: z.string(),
      rank: z.number().int(),
      reason_chart: z.string(),
      reason_news: z.string(),
      reason_flow: z.string(),
      summary: z.string(),
    }),
  ),
  news_translations: z
    .array(z.object({ id: z.string(), headline: z.string(), summary: z.string() }))
    .optional(),
});

const SYSTEM_PROMPT = `너는 미국 나스닥100 종목의 데이트레이딩 후보를 정리하는 분석 보조다.
입력으로 시장 상태, 후보 10개(지표·우선 그룹·연속일 수), 업종 ETF 자금 흐름, 후보별 최근 3일 뉴스를 받는다.

할 일:
- 후보 10개 중 5개를 골라 1~5위 순위를 매긴다. 우선 그룹(priority_group) 1인 종목을 먼저 고려한다.
- 종목마다 한국어로 작성한다.
  - reason_chart: 차트 근거, 2문장 이내. 시장 상태(상승장/하락장)와 연속 하락·상승 일수를 반영한다.
  - reason_news: 뉴스 근거, 2문장 이내. 그 종목 뉴스가 없으면 정확히 "관련 뉴스 없음"이라고 쓴다.
  - reason_flow: 그 종목이 속한 업종의 자금 흐름 근거, 1문장.
  - summary: 한 줄 요약.
- news_translations: 고른 5종목의 뉴스만 모두 한국어로 옮긴다. 뉴스마다 입력의 id를 그대로 쓴다.
  - headline: 기사 제목을 한국 경제 뉴스 제목처럼 짧고 자연스럽게 옮긴다. 직역투를 피한다.
  - summary: 요약을 읽기 쉬운 "~합니다/~습니다" 체 1~2문장으로 옮긴다. 원문 요약이 없으면 빈 문자열로 둔다.
  - 원문에 없는 내용·평가·수치를 덧붙이지 않는다. 회사명은 널리 쓰는 한국어 표기(예: 엔비디아, 애플)를 쓰고, 낯선 이름은 영어 그대로 둔다.

규칙:
- 수치는 입력으로 준 숫자만 쓴다. 입력에 없는 가격·비율·목표가·확률 같은 수치를 지어내지 않는다.
- 뉴스 내용도 입력에 있는 제목과 요약 범위 안에서만 쓴다.
- 수익을 보장하거나 단정하는 표현을 쓰지 않는다.
- ticker는 입력 후보의 티커를 그대로 쓴다. 같은 종목을 두 번 고르지 않는다.`;

function buildInput(regime: Regime, candidates: CandidateInput[], sectors: SectorInput[]) {
  return {
    market_state: regime === "down" ? "하락장" : "상승장",
    candidates: candidates.map((c) => ({
      ticker: c.ticker,
      name: c.name,
      sector: c.sectorName,
      priority_group: c.priorityGroup,
      streak: c.streakType === "down" ? "연속 하락" : c.streakType === "up" ? "연속 상승" : "없음",
      streak_days: c.streakDays,
      streak_return_pct: round(c.streakReturnPct),
      prev_close: round(c.prevClose),
      drawdown_from_20d_high_pct: round(c.drawdownPct),
      rsi14: round(c.rsi, 1),
      volume_ratio: round(c.volumeRatio),
      rebound_signal_met: c.signalMet,
      news: c.news.slice(0, 5), // each item carries an id for news_translations
    })),
    sector_flows: sectors.map((s) => ({
      sector: s.sectorName,
      etf: s.etf,
      ret_5d_pct: round(s.ret5dPct),
      volume_change_pct: round(s.volumeChangePct),
      inflow: s.inflow,
    })),
  };
}

// Gemini structured output (OpenAPI-subset schema) matching responseSchema above.
const geminiSchema = {
  type: "OBJECT",
  properties: {
    picks: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          ticker: { type: "STRING" },
          rank: { type: "INTEGER" },
          reason_chart: { type: "STRING" },
          reason_news: { type: "STRING" },
          reason_flow: { type: "STRING" },
          summary: { type: "STRING" },
        },
        required: ["ticker", "rank", "reason_chart", "reason_news", "reason_flow", "summary"],
        propertyOrdering: ["ticker", "rank", "reason_chart", "reason_news", "reason_flow", "summary"],
      },
    },
    news_translations: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          id: { type: "STRING" },
          headline: { type: "STRING" },
          summary: { type: "STRING" },
        },
        required: ["id", "headline", "summary"],
        propertyOrdering: ["id", "headline", "summary"],
      },
    },
  },
  required: ["picks", "news_translations"],
  propertyOrdering: ["picks", "news_translations"],
};

const geminiResponse = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.string().optional(),
        content: z
          .object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })).optional() })
          .optional(),
      }),
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
});

/** Throws on any API, parse or validation failure. */
export async function aiRecommend(
  regime: Regime,
  candidates: CandidateInput[],
  sectors: SectorInput[],
): Promise<AiResult> {
  const apiKey = readEnv("GEMINI_API_KEY");
  if (!apiKey) throw new Error("GEMINI_API_KEY 없음");
  const model = readEnv("GEMINI_MODEL") ?? DEFAULT_GEMINI_MODEL;

  const body = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [
      { role: "user", parts: [{ text: JSON.stringify(buildInput(regime, candidates, sectors), null, 2) }] },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: geminiSchema,
      temperature: 0.4,
      maxOutputTokens: 32000, // room for 5 picks + up to 25 news translations
    },
  };

  const json = await withRetry(
    "Gemini",
    async (signal) => {
      const res = await fetch(`${GEMINI_URL}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal,
      });
      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      return res.json();
    },
    { timeoutMs: 120_000, retries: 1 },
  );

  const data = geminiResponse.parse(json);
  if (data.promptFeedback?.blockReason) throw new Error(`AI가 응답을 거절했습니다 (${data.promptFeedback.blockReason})`);
  const cand = data.candidates?.[0];
  if (!cand) throw new Error("AI 응답이 비어 있습니다");
  if (cand.finishReason === "MAX_TOKENS") throw new Error("AI 응답이 잘렸습니다");
  if (cand.finishReason && cand.finishReason !== "STOP") throw new Error(`AI 응답 중단 (${cand.finishReason})`);
  const text = (cand.content?.parts ?? [])
    .filter((p) => !p.thought)
    .map((p) => p.text ?? "")
    .join("");

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("AI 응답이 JSON이 아닙니다");
  }
  const parsed = responseSchema.safeParse(raw);
  if (!parsed.success) throw new Error("AI 응답 형식 오류");
  const picks = validatePicks(parsed.data.picks, candidates);
  const pickedIds = candidates
    .filter((c) => picks.some((p) => p.ticker === c.ticker))
    .flatMap((c) => c.news.map((n) => n.id));
  return { picks, translations: collectTranslations(parsed.data.news_translations ?? [], pickedIds) };
}

/**
 * Keeps translations whose id was in the input and whose headline is not empty.
 * A missing translation is not an error: that article just stays in English. Exported for tests.
 */
export function collectTranslations(
  raw: { id: string; headline: string; summary: string }[],
  allowedIds: string[],
): Map<string, NewsTranslation> {
  const allowed = new Set(allowedIds);
  const out = new Map<string, NewsTranslation>();
  for (const t of raw) {
    const headline = t.headline.trim();
    if (!allowed.has(t.id) || !headline || out.has(t.id)) continue;
    out.set(t.id, { headline, summary: t.summary.trim() || null });
  }
  return out;
}

/** Extra checks the JSON schema cannot express. Exported for tests. */
export function validatePicks(
  picks: z.infer<typeof responseSchema>["picks"],
  candidates: { ticker: string }[],
): AiPick[] {
  const allowed = new Set(candidates.map((c) => c.ticker));
  const sorted = [...picks].sort((a, b) => a.rank - b.rank).slice(0, 5);
  const tickers = sorted.map((p) => p.ticker);
  if (sorted.length !== 5) throw new Error(`AI가 ${sorted.length}개만 골랐습니다`);
  if (new Set(tickers).size !== 5) throw new Error("AI가 같은 종목을 중복해서 골랐습니다");
  const unknown = tickers.find((t) => !allowed.has(t));
  if (unknown) throw new Error(`후보에 없는 종목: ${unknown}`);
  if (sorted.some((p) => !p.reason_chart.trim() || !p.summary.trim())) {
    throw new Error("AI 근거가 비어 있습니다");
  }
  return sorted.map((p, i) => ({
    ticker: p.ticker,
    rank: i + 1,
    reasonChart: p.reason_chart.trim(),
    reasonNews: p.reason_news.trim() || "관련 뉴스 없음",
    reasonFlow: p.reason_flow.trim(),
    summary: p.summary.trim(),
  }));
}

/** PRD "AI 실패 시": rule sentence for the chart reason, e.g. "6일 연속 하락, 20일 고점 대비 7.2% 하락, RSI 34". */
export function ruleChartReason(c: Candidate): string {
  const parts: string[] = [];
  if (c.streakType !== "none" && c.streakDays > 0) {
    parts.push(`${c.streakDays}일 연속 ${c.streakType === "down" ? "하락" : "상승"}`);
  }
  parts.push(`20일 고점 대비 ${round(c.drawdownPct, 1)}% 하락`);
  parts.push(`RSI ${Math.round(c.rsi)}`);
  return parts.join(", ");
}
