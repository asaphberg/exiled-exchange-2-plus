import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { readResult, STAT_RESOLVER } from "@/web/ai/analysis";
import {
  buildUpgradeSearch,
  normalizeStatText,
  slotCategory,
} from "@/web/ai/upgrade-search";

describe("upgrade searches", () => {
  beforeAll(async () => {
    setupTests();
    await init("en");
  });

  it("reads stat texts the way the data writes them", () => {
    expect(normalizeStatText("+48 to maximum Life")).toBe("# to maximum Life");
    expect(normalizeStatText("+# to maximum Life")).toBe("# to maximum Life");
    expect(normalizeStatText("+12%  to Cold Resistance")).toBe(
      "#% to Cold Resistance",
    );
    expect(normalizeStatText("Adds 6 to 12 Physical Damage to Attacks")).toBe(
      "Adds # to # Physical Damage to Attacks",
    );
    expect(normalizeStatText("10.5% increased Movement Speed")).toBe(
      "#% increased Movement Speed",
    );
  });

  it("knows the item type of each slot", () => {
    expect(slotCategory("Ring 2")).toBe("accessory.ring");
    expect(slotCategory("Body Armour")).toBe("armour.chest");
    expect(slotCategory("Charm 1")).toBe("flask.charm");
    expect(slotCategory("Flask 2")).toBe("flask.mana");
    expect(slotCategory("Weapon 1", "Snare Trap")).toBe("weapon.trap");
    expect(slotCategory("Weapon 1 Swap", "Crone Knife")).toBe("weapon.dagger");
    expect(slotCategory("Weapon 1", "Mystery Thing")).toBeUndefined();
  });

  it("finds trade ids with the app's data, local on weapons and global elsewhere", () => {
    expect(STAT_RESOLVER.resolve("# to maximum Life", false)).toBe(
      "explicit.stat_3299347043",
    );
    expect(STAT_RESOLVER.resolve("#% increased Attack Speed", false)).toBe(
      "explicit.stat_681332047",
    );
    expect(STAT_RESOLVER.resolve("#% increased Attack Speed", true)).toBe(
      "explicit.stat_210067635",
    );
    expect(
      STAT_RESOLVER.resolve("Adds # to # Physical Damage to Attacks", false),
    ).toBe("explicit.stat_3032590688");
    expect(
      STAT_RESOLVER.resolve("no stat is written like this", false),
    ).toBeUndefined();
  });

  it("builds a search with the stats it found and reports the others", () => {
    const { body, targets } = buildUpgradeSearch(
      {
        slot: "Gloves",
        goal: "Life and cold resistance",
        priority: "high",
        stats: [
          { text: "+# to maximum Life", min: 40 },
          { text: "+#% to Cold Resistance", min: 15 },
          { text: "#% increased Attack Speed", min: 5 },
          { text: "something that does not exist", min: 3 },
        ],
      },
      "armour.gloves",
      STAT_RESOLVER,
    );
    expect(targets.map((t) => Boolean(t.tradeId))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(body.query).toMatchObject({
      status: { option: "securable" },
      filters: {
        type_filters: { filters: { category: { option: "armour.gloves" } } },
      },
    });
    const filters = (
      body.query.stats as Array<{
        filters: Array<{ id: string; value: { min: number } }>;
      }>
    )[0].filters;
    expect(filters.map((f) => f.value.min)).toEqual([40, 15, 5]);
    expect(filters[2].id).toBe("explicit.stat_681332047");
    // for a manual check on the trade site
    fs.writeFileSync(
      "C:/Users/PC/AppData/Local/Temp/claude/s/474495199191/scratchpad/upgrade-body.json",
      JSON.stringify(body),
    );
  });

  it("reads the upgrades of the AI's answer", () => {
    const res = readResult({
      summary: "s",
      correct_choices: [],
      actions: [],
      upgrades: [
        {
          slot: "Boots",
          goal: "Keep movement speed, add life",
          priority: "high",
          stats: [
            { text: "#% increased Movement Speed", min: 20 },
            { text: "" },
            { text: "+# to maximum Life", min: "x" },
          ],
        },
        { slot: "Belt", goal: "no stats", priority: "low", stats: [] },
        { goal: "no slot" },
      ],
    });
    expect(res.upgrades).toEqual([
      {
        slot: "Boots",
        goal: "Keep movement speed, add life",
        priority: "high",
        stats: [
          { text: "#% increased Movement Speed", min: 20 },
          { text: "+# to maximum Life", min: 0 },
        ],
      },
    ]);
  });
});
