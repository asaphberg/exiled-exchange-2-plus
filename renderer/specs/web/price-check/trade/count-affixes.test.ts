import { describe, expect, it } from "vitest";
import { countAffixes } from "@/web/price-check/trade/pathofexile-trade";

type Arg = Parameters<typeof countAffixes>[0];
const listing = (item: Record<string, unknown>) => ({ item }) as unknown as Arg;

describe("countAffixes", () => {
  it("counts tiers from the extended mod list", () => {
    const res = countAffixes(
      listing({
        extended: {
          mods: {
            explicit: [{ tier: "P4" }, { tier: "P6" }, { tier: "S3" }],
            fractured: [{ tier: "S1" }],
          },
        },
      }),
    );
    expect(res).toEqual({ prefixes: 2, suffixes: 2 });
  });

  it("counts a hybrid mod shown on two lines only once", () => {
    const hybrid = { name: "Tempered", tier: "P5", magnitudes: [] };
    const res = countAffixes(
      listing({
        explicitMods: [
          { description: "a", hash: "1", mods: [hybrid] },
          { description: "b", hash: "2", mods: [hybrid] },
          {
            description: "c",
            hash: "3",
            mods: [
              { name: "Glinting", tier: "P6", magnitudes: [] },
              { name: "of Haste", tier: "S2", magnitudes: [] },
            ],
          },
        ],
      }),
    );
    expect(res).toEqual({ prefixes: 2, suffixes: 1 });
  });

  it("counts unrevealed (veiled) affixes", () => {
    const res = countAffixes(
      listing({
        extended: { mods: { explicit: [{ tier: "P1" }] } },
        veiledMods: ["Prefix veiled", "Suffix veiled"],
      }),
    );
    expect(res).toEqual({ prefixes: 2, suffixes: 1 });
  });

  it("is undefined without tier information", () => {
    expect(countAffixes(listing({ explicitMods: ["text only"] }))).toBe(
      undefined,
    );
  });
});
