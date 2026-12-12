import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseClipboard } from "@/parser";
import { ItemCategory } from "@/parser/meta";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { initUiModFilters } from "@/web/price-check/filters/create-stat-filters";

// "Medallion Trap" is a new base: not in the item data, only on the trade site
vi.mock("@/web/background/TradeData", () => ({
  useTradeData: () => ({
    tradeItemData: { value: new Set(["Medallion Trap"]) },
    tradeStatData: { value: new Map() },
    tradeStatDataSet: { value: new Set() },
    expressInterest: () => {},
    load: async () => {},
    isLoading: { value: false },
    error: { value: null },
  }),
}));

const TRAP = `Item Class: Traps
Rarity: Rare
Grim Snare
Medallion Trap
--------
Physical Damage: 34-56 (augmented)
Fire Damage: 19-19 (augmented)
Critical Hit Chance: 12.00%
Attacks per Second: 1.70
--------
Requires: Level 54
--------
Item Level: 54
--------
{ Prefix Modifier "Glinting" (Tier: 7) — Damage, Physical, Attack }
Adds 17(15-20) to 17(25-30) Physical Damage
{ Prefix Modifier "Tempered" (Tier: 4) — Damage, Physical, Attack }
99(85-99)% increased Physical Damage
{ Prefix Modifier "Heated" (Tier: 7) — Damage, Elemental, Fire, Attack }
Adds 19(15-20) to 19(25-30) Fire Damage
`;

describe("base only known by the trade site", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("takes the category from Item Class and gets DPS filters", () => {
    const res = parseClipboard(TRAP);
    expect(res.isOk()).toBe(true);
    const item = res._unsafeUnwrap();

    expect(item.category).toBe(ItemCategory.Trap);
    expect(item.weaponPHYSICAL).toBeGreaterThan(0);
    expect(item.weaponELEMENTAL).toBeGreaterThan(0);

    const filters = initUiModFilters(item, {
      searchStatRange: 10,
      defaultAllSelected: false,
    } as Parameters<typeof initUiModFilters>[1]);
    const refs = filters.map((f) => f.statRef);

    expect(refs).toContain("Total DPS: #");
    expect(refs).toContain("Physical DPS: #");
    expect(refs).toContain("Elemental DPS: #");
  });
});
