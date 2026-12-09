// Time zone helpers (US Eastern ↔ Korea). DST handled by date-fns-tz.
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export const NY_TZ = "America/New_York";
export const KST_TZ = "Asia/Seoul";

/** US trading date (YYYY-MM-DD) of an instant. */
export const nyDate = (d: Date) => formatInTimeZone(d, NY_TZ, "yyyy-MM-dd");
/** Korean date (YYYY-MM-DD) of an instant. */
export const kstDate = (d: Date) => formatInTimeZone(d, KST_TZ, "yyyy-MM-dd");
/** Minutes since midnight in New York. */
export const nyMinutes = (d: Date) => {
  const [h, m] = formatInTimeZone(d, NY_TZ, "HH:mm").split(":").map(Number);
  return h * 60 + m;
};
/** "2026-12-09 06:30" in KST. */
export const formatKst = (d: Date | string, pattern = "yyyy-MM-dd HH:mm") =>
  formatInTimeZone(typeof d === "string" ? new Date(d) : d, KST_TZ, pattern);

/** KST "HH:mm" of a New York wall-clock time on a given US date. */
export function nyTimeToKst(usDate: string, nyMinute: number): string {
  const h = String(Math.floor(nyMinute / 60)).padStart(2, "0");
  const m = String(nyMinute % 60).padStart(2, "0");
  const instant = fromZonedTime(`${usDate}T${h}:${m}:00`, NY_TZ);
  return formatInTimeZone(instant, KST_TZ, "HH:mm");
}

/** Next weekday after a YYYY-MM-DD date (holidays are not known in advance). */
export function nextWeekday(usDate: string): string {
  const d = new Date(`${usDate}T00:00:00Z`);
  do d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  return d.toISOString().slice(0, 10);
}
