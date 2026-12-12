import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  fixSearchStats,
  type StatData,
  type StatEntry,
} from "@/web/ai/trade-fix";
import { widenSearch } from "@/web/ai/guide-notes";
import { equivalentStatKeys } from "@/web/build/compare";

// the app's real stat data
const LINES = fs
  .readFileSync(
    path.join(__dirname, "../../../public/data/en/stats.ndjson"),
    "utf8",
  )
  .split("\n")
  .filter(Boolean);
const DATA: StatData = {
  byTradeId: (id) => {
    const line = LINES.find((l) => l.includes(`"${id}"`));
    return line ? (JSON.parse(line) as StatEntry) : undefined;
  },
  byRef: (ref) => {
    for (const line of LINES.filter((l) =>
      l.includes(`"ref": ${JSON.stringify(ref)}`),
    )) {
      const e = JSON.parse(line) as StatEntry;
      const s = e.stats
        ? e.stats.find((x) => x.ref === ref)
        : e.ref === ref
          ? e
          : undefined;
      if (s) return s;
    }
    return undefined;
  },
};

const search = (category: string | undefined, ...ids: string[]) => ({
  query: {
    stats: [
      { type: "and", filters: ids.map((id) => ({ id, value: { min: 1 } })) },
    ],
    ...(category
      ? {
          filters: {
            type_filters: { filters: { category: { option: category } } },
          },
        }
      : {}),
  },
});
const ids = (body: { query: Record<string, unknown> }) =>
  (
    body.query.stats as Array<{ filters: Array<{ id: string }> }>
  )[0].filters.map((f) => f.id);

describe("fixing guide trade searches", () => {
  it("rings get the attack version of a weapon's added damage", () => {
    const res = fixSearchStats(
      search("accessory.ring", "explicit.stat_1940865751"),
      DATA,
    );
    expect(ids(res.body)).toEqual(["explicit.stat_3032590688"]);
    expect(res.fixes).toEqual([
      {
        kind: "swapped",
        from: "Adds # to # Physical Damage",
        to: "Adds # to # Physical Damage to Attacks",
        reason: "weapon-only",
      },
    ]);
  });

  it("gloves get global attack speed instead of the weapon's local one", () => {
    const res = fixSearchStats(
      search(
        "armour.gloves",
        "explicit.stat_3299347043",
        "explicit.stat_210067635",
      ),
      DATA,
    );
    expect(ids(res.body)).toEqual([
      "explicit.stat_3299347043",
      "explicit.stat_681332047",
    ]);
    expect(res.fixes[0]).toMatchObject({
      kind: "swapped",
      reason: "weapon-only",
    });
  });

  it("weapons keep their local stats and get the local version of attack damage", () => {
    const ok = fixSearchStats(
      search(
        "weapon.trap",
        "explicit.stat_1509134228",
        "explicit.stat_1940865751",
        "explicit.stat_210067635",
      ),
      DATA,
    );
    expect(ok.fixes).toEqual([]);
    const swapped = fixSearchStats(
      search("weapon.trap", "explicit.stat_3032590688"),
      DATA,
    );
    expect(ids(swapped.body)).toEqual(["explicit.stat_1940865751"]);
  });

  it("drops weapon-only stats that have no version for the item", () => {
    const res = fixSearchStats(
      search("accessory.amulet", "explicit.stat_1509134228"),
      DATA,
    );
    expect(ids(res.body)).toEqual([]);
    expect(res.fixes).toEqual([
      {
        kind: "removed",
        from: "#% increased Physical Damage",
        reason: "weapon-only",
      },
    ]);
  });

  it("leaves searches without a category alone", () => {
    const body = search(undefined, "explicit.stat_1940865751");
    expect(fixSearchStats(body, DATA)).toEqual({ body, fixes: [] });
  });
});

describe("widening a guide search", () => {
  const base = (type: string) => ({
    slot: "Weapon 1",
    label: type,
    body: { query: { type, stats: [] }, sort: { price: "asc" } },
  });

  it("searches any trap instead of the starter base", () => {
    const res = widenSearch(
      base("Clay Trap"),
      "https://cdn/2DItems/Weapons/OneHandWeapons/Traps/Trap01.webp",
    );
    expect(res.base).toBe("Clay Trap");
    expect(res.label).toBe("weapon.trap");
    expect(res.body.query).toEqual({
      stats: [],
      filters: {
        type_filters: { filters: { category: { option: "weapon.trap" } } },
      },
    });
    // also from the name alone, for searches saved earlier
    expect(widenSearch(base("Clay Trap")).label).toBe("weapon.trap");
  });

  it("keeps charm and flask types, which change what the item does", () => {
    const charm = { ...base("Thawing Charm"), slot: "Charm" };
    expect(
      widenSearch(charm, "https://cdn/2DItems/Charms/ThawingCharm.webp"),
    ).toBe(charm);
  });
});

describe("comparing guide stats with your items", () => {
  it("counts a weapon's added damage and the attack version as the same on jewellery", () => {
    expect(equivalentStatKeys("Ring 1", "adds # to # physical damage")).toEqual(
      ["adds # to # physical damage", "adds # to # physical damage to attacks"],
    );
    expect(
      equivalentStatKeys("Weapon 1", "adds # to # fire damage to attacks"),
    ).toContain("adds # to # fire damage");
    expect(equivalentStatKeys("Helmet", "# to maximum life")).toEqual([
      "# to maximum life",
    ]);
  });
});

describe("link to one listing", () => {
  it("narrows the search to the seller and the exact price", async () => {
    const { listingSearch } = await import("@/web/ai/analysis");
    const body = {
      query: {
        status: { option: "securable" },
        filters: {
          type_filters: { filters: { category: { option: "weapon.trap" } } },
        },
      },
      sort: { price: "asc" },
    };
    const res = listingSearch(body, {
      accountName: "Seller#1234",
      priceAmount: 1,
      priceCurrencyTag: "chaos",
    });
    expect(res.query.filters).toEqual({
      type_filters: { filters: { category: { option: "weapon.trap" } } },
      trade_filters: {
        filters: {
          account: { input: "Seller#1234" },
          price: { option: "chaos", min: 1, max: 1 },
        },
      },
    });
    // the tier's own search is not changed
    expect(body.query.filters).not.toHaveProperty("trade_filters");
  });
});
