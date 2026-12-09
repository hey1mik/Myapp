// JSON file storage formats (replaces the PRD's DB tables).
// Files live in data/history/ and are committed to the repository by GitHub Actions.
//   daily/YYYY-MM-DD.json  one file per Korean recommendation date (DailyRecord)
//   baselines.json         random hit-ratio baseline per US trading day (Baseline[])
//   job_runs.json          recent pipeline runs (JobRun[], newest last)
// All timestamps are ISO 8601 strings in UTC ("...Z"). Dates are "YYYY-MM-DD".
import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoDateTime = z.iso.datetime();

// PRD table `hourly_profiles`
export const hourlyProfileSchema = z.object({
  slot: z.number().int().min(0), // 0 = first hour of the regular session
  kstHour: z.string(), // e.g. "23:30~00:30"
  avgCumReturnPct: z.number(),
});

// PRD table `news_items`
export const newsItemSchema = z.object({
  headline: z.string(),
  summary: z.string().nullable(),
  // Korean translation written by F3 (AI). Missing in older files or when AI failed.
  headlineKo: z.string().nullable().optional(),
  summaryKo: z.string().nullable().optional(),
  url: z.string(),
  source: z.string().nullable(),
  publishedAt: isoDateTime,
});

// PRD table `results`
export const resultSchema = z.object({
  sessionDate: isoDate, // US trading day that was judged
  open: z.number(),
  close: z.number(),
  returnPct: z.number(),
  isHit: z.boolean(),
  judgedAt: isoDateTime,
});

// PRD table `recommendations` (one row = one pick)
export const pickSchema = z.object({
  rank: z.number().int().min(1).max(5),
  ticker: z.string(),
  name: z.string(),
  sectorEtf: z.string(),
  prevClose: z.number(),
  priorityGroup: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  streakType: z.enum(["down", "up", "none"]),
  streakDays: z.number().int().min(0),
  streakReturnPct: z.number(),
  drawdownPct: z.number(),
  rsi: z.number(),
  volumeRatio: z.number(),
  signalMet: z.boolean(),
  reasonChart: z.string(),
  reasonNews: z.string().nullable(),
  reasonFlow: z.string().nullable(),
  summary: z.string().nullable(),
  buyWindow: z.string().nullable(), // e.g. "23:30~00:30" (KST)
  sellWindow: z.string().nullable(),
  hourlyProfile: z.array(hourlyProfileSchema),
  news: z.array(newsItemSchema),
  result: resultSchema.nullable(), // filled in by F5 on a later run
});

// PRD table `sector_flows`
export const sectorFlowSchema = z.object({
  etf: z.string(),
  sectorName: z.string(),
  ret5dPct: z.number(),
  volumeChangePct: z.number(),
  inflow: z.boolean(),
});

// PRD table `market_states`
export const marketStateSchema = z.object({
  regime: z.enum(["up", "down"]),
  qqqClose: z.number(),
  qqqMa20: z.number(),
});

export const dailyRecordSchema = z.object({
  recDate: isoDate, // Korean date the recommendation was generated
  sessionDate: isoDate, // last US daily bar used for the indicators (기준 거래일)
  generatedAt: isoDateTime,
  aiStatus: z.enum(["ok", "failed"]),
  market: marketStateSchema,
  sectorFlows: z.array(sectorFlowSchema),
  picks: z.array(pickSchema),
  // Why rank 1 is the single best pick (F3 AI). Null when AI failed; missing in older files.
  topPickReason: z.string().nullable().optional(),
  // 업종 번외 추천: one stock from the strongest-flow sector, up-market rules. Not judged by F5.
  sectorBonus: z
    .object({
      etf: z.string(),
      sectorName: z.string(),
      ret5dPct: z.number(),
      volumeChangePct: z.number(),
      inflow: z.boolean(),
      ticker: z.string(),
      name: z.string(),
      prevClose: z.number(),
      streakType: z.enum(["down", "up", "none"]),
      streakDays: z.number().int(),
      streakReturnPct: z.number(),
      rsi: z.number(),
      volumeRatio: z.number(),
      reason: z.string(), // rule sentence, always present
      // F3 AI reasons; null when that call failed, missing in older files
      summary: z.string().nullable().optional(),
      why: z.string().nullable().optional(),
      reasonChart: z.string().nullable().optional(),
      reasonNews: z.string().nullable().optional(),
      reasonFlow: z.string().nullable().optional(),
      // F4
      buyWindow: z.string().nullable().optional(),
      sellWindow: z.string().nullable().optional(),
      news: z.array(newsItemSchema).optional(),
    })
    .nullable()
    .optional(),
});

// PRD table `daily_baselines`
export const baselineSchema = z.object({
  sessionDate: isoDate,
  hitRatioAll: z.number().nullable(), // null when the market was closed
  sampleCount: z.number().int().min(0),
  marketClosed: z.boolean(),
});

// PRD table `job_runs`
export const jobRunSchema = z.object({
  startedAt: isoDateTime,
  finishedAt: isoDateTime.nullable(),
  status: z.enum(["success", "failed", "skipped"]),
  message: z.string().nullable(),
});

export type HourlyProfile = z.infer<typeof hourlyProfileSchema>;
export type SectorBonus = NonNullable<z.infer<typeof dailyRecordSchema>["sectorBonus"]>;
export type NewsItem = z.infer<typeof newsItemSchema>;
export type PickResult = z.infer<typeof resultSchema>;
export type Pick = z.infer<typeof pickSchema>;
export type SectorFlow = z.infer<typeof sectorFlowSchema>;
export type MarketState = z.infer<typeof marketStateSchema>;
export type DailyRecord = z.infer<typeof dailyRecordSchema>;
export type Baseline = z.infer<typeof baselineSchema>;
export type JobRun = z.infer<typeof jobRunSchema>;
