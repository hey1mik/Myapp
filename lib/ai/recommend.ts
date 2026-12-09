// F3: the only place the app calls AI (Google Gemini API, free tier).
// Two separate calls so a translation problem never costs the recommendation:
//   1. aiRecommend: picks 5 of the 10 candidates and writes Korean reasons.
//      Any failure is reported to the caller, which applies the PRD "AI 실패 시" fallback.
//   2. aiBonusReasons: reasons for the sector bonus stock (번외편). On failure the rule sentence stays.
//   3. aiTranslateNews: Korean translation of the picked stocks' (and the bonus stock's) news.
//      On failure the caller keeps the news in English.
// Responses are JSON, validated with zod.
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
  news: { headline: string; summary: string | null }[];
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

export interface NewsToTranslate {
  id: string;
  headline: string;
  summary: string | null;
}

export interface NewsTranslation {
  headline: string;
  summary: string | null;
}

// ── shared Gemini call ──────────────────────────────────────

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

/** Calls generateContent with a JSON schema and returns the parsed JSON. Throws with a short reason. */
async function callGemini(label: string, system: string, user: string, schema: object): Promise<unknown> {
  const apiKey = readEnv("GEMINI_API_KEY");
  if (!apiKey) throw new Error("GEMINI_API_KEY 없음");
  const model = readEnv("GEMINI_MODEL") ?? DEFAULT_GEMINI_MODEL;

  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: schema,
      temperature: 0.4,
      maxOutputTokens: 32000,
    },
  };

  const json = await withRetry(
    label,
    async (signal) => {
      const res = await fetch(`${GEMINI_URL}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal,
      });
      if (!res.ok) {
        // Google's error body has a status like RESOURCE_EXHAUSTED and a message; no key in it.
        const err = (await res.json().catch(() => null)) as { error?: { status?: string; message?: string } } | null;
        const detail = [err?.error?.status, err?.error?.message?.slice(0, 160)].filter(Boolean).join(" ");
        throw new Error(`${label} HTTP ${res.status}${detail ? ` ${detail}` : ""}`);
      }
      return res.json();
    },
    // The free tier sometimes answers 503 "high demand" for a short while: wait longer between tries.
    { timeoutMs: 150_000, retries: 2, delayMs: 20_000 },
  );

  const data = geminiResponse.parse(json);
  if (data.promptFeedback?.blockReason) throw new Error(`${label}: 응답 거절 (${data.promptFeedback.blockReason})`);
  const cand = data.candidates?.[0];
  if (!cand) throw new Error(`${label}: 응답이 비어 있음`);
  if (cand.finishReason === "MAX_TOKENS") throw new Error(`${label}: 응답이 잘림 (MAX_TOKENS)`);
  if (cand.finishReason && cand.finishReason !== "STOP") throw new Error(`${label}: 응답 중단 (${cand.finishReason})`);
  const text = (cand.content?.parts ?? [])
    .filter((p) => !p.thought)
    .map((p) => p.text ?? "")
    .join("");
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label}: 응답이 JSON이 아님`);
  }
}

// ── 1. recommendation ───────────────────────────────────────

export interface AiRecommendation {
  picks: AiPick[];
  /** Why rank 1 is the best of the 5; null when the AI left it empty. */
  topPickReason: string | null;
}

const picksSchema = z.object({
  top_pick_reason: z.string(),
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
});

const picksGeminiSchema = {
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
    top_pick_reason: { type: "STRING" },
  },
  required: ["picks", "top_pick_reason"],
  propertyOrdering: ["picks", "top_pick_reason"],
};

const RECOMMEND_PROMPT = `너는 미국 나스닥100 종목의 데이트레이딩 후보를 정리하는 분석 보조다.
입력으로 시장 상태, 후보 10개(지표·우선 그룹·연속일 수), 업종 ETF 자금 흐름, 후보별 최근 3일 뉴스를 받는다.

할 일:
- 후보 10개 중 5개를 골라 1~5위 순위를 매긴다. 우선 그룹(priority_group) 1인 종목을 먼저 고려한다.
- 종목마다 한국어로 작성한다.
  - reason_chart: 차트 근거, 2문장 이내. 시장 상태(상승장/하락장)와 연속 하락·상승 일수를 반영한다.
  - reason_news: 뉴스 근거, 2문장 이내. 그 종목 뉴스가 없으면 정확히 "관련 뉴스 없음"이라고 쓴다.
  - reason_flow: 그 종목이 속한 업종의 자금 흐름 근거, 1문장.
  - summary: 한 줄 요약.
- 1위 종목은 5종목 중 가장 추천하는 종목이다.
  - top_pick_reason: 1위 종목을 가장 추천하는 이유를 나머지 4종목과 비교해 3문장 이내로 쓴다. "~합니다/~습니다" 체로 쓴다.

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
      news: c.news.slice(0, 5),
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

/** Throws on any API, parse or validation failure. */
export async function aiRecommend(
  regime: Regime,
  candidates: CandidateInput[],
  sectors: SectorInput[],
): Promise<AiRecommendation> {
  const raw = await callGemini(
    "AI 추천",
    RECOMMEND_PROMPT,
    JSON.stringify(buildInput(regime, candidates, sectors), null, 2),
    picksGeminiSchema,
  );
  const parsed = picksSchema.safeParse(raw);
  if (!parsed.success) throw new Error("AI 추천: 응답 형식 오류");
  return {
    picks: validatePicks(parsed.data.picks, candidates),
    topPickReason: parsed.data.top_pick_reason.trim() || null,
  };
}

/** Extra checks the JSON schema cannot express. Exported for tests. */
export function validatePicks(
  picks: z.infer<typeof picksSchema>["picks"],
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

// ── 2. sector bonus reasons (번외편) ─────────────────────────

export interface BonusInput {
  regime: Regime;
  sector: SectorInput;
  stock: CandidateInput;
}

export interface BonusReasons {
  summary: string;
  why: string;
  reasonChart: string;
  reasonNews: string;
  reasonFlow: string;
}

const bonusSchema = z.object({
  summary: z.string(),
  why: z.string(),
  reason_chart: z.string(),
  reason_news: z.string(),
  reason_flow: z.string(),
});

const bonusGeminiSchema = {
  type: "OBJECT",
  properties: {
    summary: { type: "STRING" },
    why: { type: "STRING" },
    reason_chart: { type: "STRING" },
    reason_news: { type: "STRING" },
    reason_flow: { type: "STRING" },
  },
  required: ["summary", "why", "reason_chart", "reason_news", "reason_flow"],
  propertyOrdering: ["summary", "why", "reason_chart", "reason_news", "reason_flow"],
};

const BONUS_PROMPT = `너는 미국 나스닥100 종목의 데이트레이딩 후보를 정리하는 분석 보조다.
이 종목은 "번외편"이다: 최근 5거래일 자금 흐름이 가장 강한 업종에서, 시장 상태와 관계없이 상승 추세 조건
(3일 이상 연속 상승 우선 → 반등 신호 → 상승 점수 순)으로 고른 1종목이다. 과열을 피하려고 RSI 62 이상 종목은 처음부터 제외했다.
입력으로 시장 상태, 그 업종의 자금 흐름, 종목 지표, 최근 3일 뉴스를 받는다. 모두 한국어로, "~합니다/~습니다" 체로 쓴다.

- summary: 한 줄 요약.
- why: 이 업종에서 이 종목을 가장 추천하는 이유, 3문장 이내. 시장 상태가 하락장이면 그 속에서 주목할 이유를 쓴다.
- reason_chart: 차트 근거, 2문장 이내. 연속 상승·하락 일수와 지표를 반영한다.
- reason_news: 뉴스 근거, 2문장 이내. 뉴스가 없으면 정확히 "관련 뉴스 없음"이라고 쓴다.
- reason_flow: 업종 자금 흐름 근거, 1문장.

규칙:
- 수치는 입력으로 준 숫자만 쓴다. 입력에 없는 가격·비율·목표가·확률 같은 수치를 지어내지 않는다.
- 뉴스 내용도 입력에 있는 제목과 요약 범위 안에서만 쓴다.
- 수익을 보장하거나 단정하는 표현을 쓰지 않는다.`;

/** Throws on failure; the caller then keeps the rule sentence only. */
export async function aiBonusReasons({ regime, sector, stock: c }: BonusInput): Promise<BonusReasons> {
  const input = {
    market_state: regime === "down" ? "하락장" : "상승장",
    sector_flow: {
      sector: sector.sectorName,
      etf: sector.etf,
      ret_5d_pct: round(sector.ret5dPct),
      volume_change_pct: round(sector.volumeChangePct),
      inflow: sector.inflow,
    },
    stock: {
      ticker: c.ticker,
      name: c.name,
      streak: c.streakType === "down" ? "연속 하락" : c.streakType === "up" ? "연속 상승" : "없음",
      streak_days: c.streakDays,
      streak_return_pct: round(c.streakReturnPct),
      prev_close: round(c.prevClose),
      drawdown_from_20d_high_pct: round(c.drawdownPct),
      rsi14: round(c.rsi, 1),
      volume_ratio: round(c.volumeRatio),
      rebound_signal_met: c.signalMet,
      news: c.news.slice(0, 5),
    },
  };
  const raw = await callGemini("번외편 근거", BONUS_PROMPT, JSON.stringify(input, null, 2), bonusGeminiSchema);
  const parsed = bonusSchema.safeParse(raw);
  if (!parsed.success) throw new Error("번외편 근거: 응답 형식 오류");
  const d = parsed.data;
  if (!d.why.trim() || !d.reason_chart.trim()) throw new Error("번외편 근거: 내용이 비어 있음");
  return {
    summary: d.summary.trim(),
    why: d.why.trim(),
    reasonChart: d.reason_chart.trim(),
    reasonNews: d.reason_news.trim() || "관련 뉴스 없음",
    reasonFlow: d.reason_flow.trim(),
  };
}

// ── 3. news translation ─────────────────────────────────────

const translationsSchema = z.object({
  translations: z.array(z.object({ id: z.string(), headline: z.string(), summary: z.string() })),
});

const translationsGeminiSchema = {
  type: "OBJECT",
  properties: {
    translations: {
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
  required: ["translations"],
};

const TRANSLATE_PROMPT = `너는 영어 증권 뉴스를 한국어로 옮기는 번역가다.
입력으로 뉴스 목록(id, headline, summary)을 받는다. 모든 뉴스를 한국어로 옮기고 id는 그대로 쓴다.

- headline: 한국 경제 뉴스 제목처럼 짧고 자연스럽게 옮긴다. 직역투를 피한다.
- summary: 읽기 쉬운 "~합니다/~습니다" 체 1~2문장으로 옮긴다. 원문 summary가 비어 있으면 빈 문자열로 둔다.
- 원문에 없는 내용·평가·수치를 덧붙이지 않는다.
- 회사명은 널리 쓰는 한국어 표기(예: 엔비디아, 애플)를 쓰고, 낯선 이름은 영어 그대로 둔다.`;

/** Korean translations keyed by news id. Throws on failure; the caller keeps English then. */
export async function aiTranslateNews(items: NewsToTranslate[]): Promise<Map<string, NewsTranslation>> {
  if (items.length === 0) return new Map();
  const input = items.map((n) => ({ id: n.id, headline: n.headline, summary: n.summary?.slice(0, 500) ?? "" }));
  const raw = await callGemini("뉴스 번역", TRANSLATE_PROMPT, JSON.stringify(input, null, 2), translationsGeminiSchema);
  const parsed = translationsSchema.safeParse(raw);
  if (!parsed.success) throw new Error("뉴스 번역: 응답 형식 오류");
  return collectTranslations(parsed.data.translations, items.map((n) => n.id));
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
