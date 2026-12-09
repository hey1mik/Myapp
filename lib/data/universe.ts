import { z } from "zod";
import nasdaq100Json from "@/data/nasdaq100.json";
import sectorEtfsJson from "@/data/sector_etfs.json";

export const SECTOR_ETFS = [
  "XLK", "XLC", "XLY", "XLP", "XLV", "XLI", "XLE", "XLF", "XLB", "XLU", "XLRE",
] as const;
export type SectorEtf = (typeof SECTOR_ETFS)[number];

const stockSchema = z.object({
  ticker: z.string().regex(/^[A-Z.]+$/),
  name: z.string().min(1),
  sectorEtf: z.enum(SECTOR_ETFS),
});
const sectorSchema = z.object({
  etf: z.enum(SECTOR_ETFS),
  sectorName: z.string().min(1),
});

export type Stock = z.infer<typeof stockSchema>;
export type Sector = z.infer<typeof sectorSchema>;

export const NASDAQ100: Stock[] = z.array(stockSchema).parse(nasdaq100Json);
export const SECTORS: Sector[] = z.array(sectorSchema).parse(sectorEtfsJson);

export function sectorName(etf: string): string {
  return SECTORS.find((s) => s.etf === etf)?.sectorName ?? etf;
}
