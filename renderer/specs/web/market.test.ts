import { describe, expect, it } from "vitest";
import {
  computeMarketStats,
  marginRange,
} from "@/web/price-check/market/market";
import { isCurrentSoftcoreLeague } from "@/web/background/Leagues";

describe("computeMarketStats", () => {
  it("returns null without valid prices", () => {
    expect(computeMarketStats([])).toBeNull();
    expect(computeMarketStats([0, -1, Number.NaN])).toBeNull();
  });

  it("uses the plain mean below 10 listings", () => {
    const stats = computeMarketStats([3, 1, 2])!;
    expect(stats.count).toBe(3);
    expect(stats.average).toBeCloseTo(2);
    expect(stats.median).toBe(2);
    expect(stats.min).toBe(1);
    expect(stats.max).toBe(3);
  });

  it("drops 10% at each end from 10 listings on", () => {
    // 1 price fixer at 0.01 and 1 outlier at 100 are ignored by the average
    const prices = [0.01, 1, 1, 1, 1, 1, 1, 1, 1, 100];
    const stats = computeMarketStats(prices)!;
    expect(stats.average).toBeCloseTo(1);
    expect(stats.median).toBe(1);
    expect(stats.min).toBe(0.01);
    expect(stats.max).toBe(100);
  });

  it("computes the median of an even count", () => {
    expect(computeMarketStats([1, 2, 3, 4])!.median).toBe(2.5);
  });
});

describe("marginRange", () => {
  it("applies below and above percentages to the average", () => {
    const range = marginRange(10, 20, 50);
    expect(range.low).toBeCloseTo(8);
    expect(range.high).toBeCloseTo(15);
  });

  it("never goes below zero", () => {
    expect(marginRange(10, 150, 0).low).toBe(0);
  });
});

describe("isCurrentSoftcoreLeague", () => {
  it.each([
    ["Fate of the Vaal", true],
    ["Rise of the Abyssal", true],
    ["Standard", false],
    ["Hardcore", false],
    ["HC Fate of the Vaal", false],
    ["Hardcore Fate of the Vaal", false],
    ["SSF Fate of the Vaal", false],
    ["HC SSF Fate of the Vaal", false],
    ["My League (PL12345)", false],
  ])("%s → %s", (id, expected) => {
    expect(isCurrentSoftcoreLeague(id)).toBe(expected);
  });
});
