import { ITEM_BY_REF, TRADE_TAG_TO_REF } from "@/assets/data";

export interface MarketStats {
  count: number;
  /** trimmed mean, in Divine Orbs */
  average: number;
  median: number;
  min: number;
  max: number;
}

/**
 * Statistics over listing prices (in Divine Orbs).
 * The average drops the cheapest and the most expensive 10% once there are
 * at least 10 listings, so price fixers and outliers move it less.
 */
export function computeMarketStats(pricesDiv: number[]): MarketStats | null {
  const sorted = pricesDiv
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  const n = sorted.length;
  if (!n) return null;

  const median =
    n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const trim = n >= 10 ? Math.floor(n * 0.1) : 0;
  const kept = sorted.slice(trim, n - trim);
  const average = kept.reduce((sum, v) => sum + v, 0) / kept.length;

  return { count: n, average, median, min: sorted[0], max: sorted[n - 1] };
}

/** Price band around the average: [average − below%, average + above%]. */
export function marginRange(
  average: number,
  belowPct: number,
  abovePct: number,
) {
  return {
    low: Math.max(0, average * (1 - belowPct / 100)),
    high: average * (1 + abovePct / 100),
  };
}

/** Currencies shown next to every price. */
export const DISPLAY_CURRENCIES = [
  { tag: "divine", ref: "Divine Orb", abbrev: "div" },
  { tag: "exalted", ref: "Exalted Orb", abbrev: "ex" },
  { tag: "chaos", ref: "Chaos Orb", abbrev: "c" },
] as const;

/** Currencies listed in the exchange rates table. */
export const RATE_TABLE_REFS = [
  "Mirror of Kalandra",
  "Divine Orb",
  "Exalted Orb",
  "Chaos Orb",
  "Orb of Annulment",
  "Vaal Orb",
  "Artificer's Orb",
  "Regal Orb",
  "Orb of Alchemy",
  "Orb of Chance",
  "Gemcutter's Prism",
  "Glassblower's Bauble",
];

export function currencyIconByRef(refName: string | undefined): string {
  if (!refName) return "%NOT_FOUND%";
  return ITEM_BY_REF("ITEM", refName)?.[0]?.icon ?? "%NOT_FOUND%";
}

export function currencyNameByRef(refName: string): string {
  return ITEM_BY_REF("ITEM", refName)?.[0]?.name ?? refName;
}

export function currencyIconByTag(tag: string): string {
  return currencyIconByRef(TRADE_TAG_TO_REF.get(tag));
}

/** Compact number: 1234 → "1.234", 12.34 → "12,3", 0.0123 → "0,012". */
export function formatAmount(value: number): string {
  const abs = Math.abs(value);
  let digits: Intl.NumberFormatOptions;
  if (abs >= 100) digits = { maximumFractionDigits: 0 };
  else if (abs >= 10) digits = { maximumFractionDigits: 1 };
  else if (abs >= 1) digits = { maximumFractionDigits: 2 };
  else digits = { maximumSignificantDigits: 2 };
  return new Intl.NumberFormat(undefined, digits).format(value);
}
