import { describe, expect, it } from "vitest";
import { NASDAQ100, SECTORS, SECTOR_ETFS, sectorName } from "./universe";

describe("universe data", () => {
  it("has about 100 Nasdaq-100 securities with unique tickers", () => {
    expect(NASDAQ100.length).toBeGreaterThanOrEqual(100);
    expect(NASDAQ100.length).toBeLessThanOrEqual(102);
    const tickers = NASDAQ100.map((s) => s.ticker);
    expect(new Set(tickers).size).toBe(tickers.length);
  });

  it("lists all 11 sector ETFs once", () => {
    expect(SECTORS.map((s) => s.etf).sort()).toEqual([...SECTOR_ETFS].sort());
  });

  it("maps an ETF code to its Korean sector name", () => {
    expect(sectorName("XLK")).toBe("기술");
  });
});
