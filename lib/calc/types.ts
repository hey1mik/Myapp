/** One regular-session daily bar. `date` is the US trading date (America/New_York). */
export interface DailyBar {
  date: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** One intraday bar. `time` is the bar start (UTC). */
export interface IntradayBar {
  time: Date;
  open: number;
  close: number;
}

export type Regime = "up" | "down";
