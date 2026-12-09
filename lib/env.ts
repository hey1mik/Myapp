// Reads environment variables safely.
// If a .env file was saved with a UTF-8 BOM, the first key can arrive as
// "﻿ANTHROPIC_API_KEY" and values can start with "﻿"; both are ignored here.
const BOM = "﻿";

export type EnvKey = "ANTHROPIC_API_KEY" | "CLAUDE_MODEL" | "FINNHUB_API_KEY";

export function readEnv(key: EnvKey): string | undefined {
  const raw = process.env[key] ?? process.env[BOM + key];
  if (raw === undefined) return undefined;
  const value = raw.replace(/^﻿/, "").trim();
  return value === "" ? undefined : value;
}

export function requireEnv(key: EnvKey): string {
  const value = readEnv(key);
  if (!value) throw new Error(`환경변수 ${key}가 설정되지 않았습니다.`);
  return value;
}
