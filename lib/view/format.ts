// Display helpers (screen text is Korean; colors: red = up, blue = down).

export const fmtPrice = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtPct = (n: number, digits = 1, sign = true) =>
  `${sign && n > 0 ? "+" : ""}${n.toFixed(digits)}%`;

export const fmtRatio = (n: number) => `${n.toFixed(2)}배`;

export const signColor = (n: number) =>
  n > 0 ? "text-rise" : n < 0 ? "text-fall" : "text-gray-700";

export function streakLabel(type: "down" | "up" | "none", days: number): string | null {
  if (type === "none" || days === 0) return null;
  return `연속 ${type === "down" ? "하락" : "상승"} ${days}일`;
}

export const regimeLabel = (regime: "up" | "down") => (regime === "up" ? "상승장" : "하락장");
