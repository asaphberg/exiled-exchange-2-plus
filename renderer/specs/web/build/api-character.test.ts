import { describe, expect, it } from "vitest";
import {
  apiCharacterToPobBuild,
  apiSlotName,
  cleanMarkup,
  type ApiCharacter,
} from "@/web/build/api-character";

const CHARACTER: ApiCharacter = {
  name: "Trapper",
  class: "Shadow2",
  level: 50,
  skills: [
    {
      typeLine: "Shrapnel Trap",
      properties: [{ name: "Level", values: [["12", 0]] }],
      socketedItems: [
        { typeLine: "Brutality I", support: true },
        { typeLine: "Rearm I", support: true },
      ],
    },
  ],
  equipment: [
    {
      inventoryId: "Weapon",
      name: "Maelstrom Implement",
      typeLine: "Snare Trap",
      baseType: "Snare Trap",
      rarity: "Rare",
      implicitMods: [{ description: "[Snare|Snares] targets [Hit]" }],
      explicitMods: [{ description: "34% increased [Physical] Damage" }],
      runeMods: ["18% increased [Physical] Damage"],
    },
    { inventoryId: "Flask", x: 1, typeLine: "Transcendent Mana Flask", rarity: "Magic" },
    { inventoryId: "Flask", x: 3, typeLine: "Thawing Charm", rarity: "Magic" },
    { inventoryId: "MainInventory", typeLine: "Wisdom Scroll" },
  ],
  passives: { hashes: [1, 2], specialisations: { set1: [3], set2: [2, 4] } },
};

describe("official API character", () => {
  it("cleans game markup", () => {
    expect(cleanMarkup("Adds 8 to 18 [Physical|Physical] Damage")).toBe(
      "Adds 8 to 18 Physical Damage",
    );
    expect(cleanMarkup("+16 to [Strength|Strength] and [Hit]")).toBe("+16 to Strength and Hit");
  });

  it("maps inventory slots, flasks and charms", () => {
    expect(apiSlotName({ inventoryId: "Helm" })).toBe("Helmet");
    expect(apiSlotName({ inventoryId: "Offhand2" })).toBe("Weapon 2 Swap");
    expect(apiSlotName({ inventoryId: "Flask", x: 0, typeLine: "Life Flask" })).toBe("Flask 1");
    expect(apiSlotName({ inventoryId: "Flask", x: 2, typeLine: "Sapphire Charm" })).toBe(
      "Charm 1",
    );
    expect(apiSlotName({ inventoryId: "MainInventory" })).toBeUndefined();
  });

  it("keeps every gem, item and passive", () => {
    const build = apiCharacterToPobBuild(CHARACTER);
    expect(build).toMatchObject({ characterName: "Trapper", className: "Shadow", level: 50 });
    expect(build.skillSets[0].groups[0].gems).toEqual([
      expect.objectContaining({ name: "Shrapnel Trap", level: 12, isSupport: false }),
      expect.objectContaining({ name: "Brutality I", isSupport: true }),
      expect.objectContaining({ name: "Rearm I", isSupport: true }),
    ]);
    const slots = build.itemSets[0].slots;
    expect(Object.keys(slots).sort()).toEqual(["Charm 2", "Flask 2", "Weapon 1"]);
    const weapon = build.items[slots["Weapon 1"]];
    expect(weapon).toMatchObject({ rarity: "RARE", name: "Maelstrom Implement", base: "Snare Trap" });
    expect(weapon.mods.map((m) => [m.kind, m.text])).toEqual([
      ["rune", "18% increased Physical Damage"],
      ["implicit", "Snares targets Hit"],
      ["explicit", "34% increased Physical Damage"],
    ]);
    expect(build.specs[0].nodes.sort()).toEqual([1, 2, 3, 4]);
  });
});

describe("charms and flasks", () => {
  it("are compared by base, whatever slot they are in", async () => {
    const { compareBuilds } = await import("@/web/build/compare");
    const { activeStage } = await import("@/web/build/pob-build");
    const charm = (inventoryId: string, x: number, typeLine: string) => ({
      inventoryId,
      x,
      typeLine,
      baseType: typeLine,
      rarity: "Magic",
    });
    const mine = apiCharacterToPobBuild({
      ...CHARACTER,
      equipment: [
        charm("Flask", 2, "Sapphire Charm"),
        charm("Flask", 3, "Thawing Charm"),
      ],
    });
    const guide = apiCharacterToPobBuild({
      ...CHARACTER,
      equipment: [charm("Flask", 2, "Thawing Charm")],
    });
    const res = compareBuilds(mine, activeStage(mine), guide, activeStage(guide));
    const bySlot = Object.fromEntries(
      res.items.map((i) => [i.slot, [i.status, i.mine?.base]]),
    );
    expect(bySlot).toEqual({
      "Charm 1": ["ok", "Thawing Charm"],
      "Charm 2": ["extra", "Sapphire Charm"],
    });
  });
});

describe("comparing with a Path of Building character", () => {
  it("knows the kind of a magic flask or charm", async () => {
    const { itemKind } = await import("@/web/build/compare");
    expect(itemKind("Sprouting Thawing Charm of the Copious")).toBe("thawing charm");
    expect(itemKind("Soaked Thawing Charm")).toBe("thawing charm");
    expect(itemKind("Novice's Transcendent Life Flask of the Bottomless")).toBe("life flask");
    expect(itemKind("Silver Charm")).toBe("silver charm");
  });

  it("counts lower gem levels apart from missing skills, and rares by half their stats", async () => {
    const { compareBuilds } = await import("@/web/build/compare");
    const { activeStage } = await import("@/web/build/pob-build");
    const gem = (typeLine: string, level: number) => ({
      typeLine,
      properties: [{ name: "Level", values: [[String(level), 0]] as Array<[string, number]> }],
      socketedItems: [],
    });
    const ring = (mods: string[]) => ({
      inventoryId: "Ring",
      name: "Some Ring",
      typeLine: "Ruby Ring",
      baseType: "Ruby Ring",
      rarity: "Rare",
      explicitMods: mods,
    });
    const mine = apiCharacterToPobBuild({
      ...CHARACTER,
      skills: [gem("Gas Arrow", 18)],
      equipment: [ring(["+50 to maximum Life", "+20% to Fire Resistance"])],
    });
    const guide = apiCharacterToPobBuild({
      ...CHARACTER,
      skills: [gem("Gas Arrow", 20), gem("Frost Bomb", 18)],
      equipment: [
        ring([
          "+70 to maximum Life",
          "+30% to Fire Resistance",
          "+25% to Cold Resistance",
          "+10 to Dexterity",
        ]),
      ],
    });
    const strict = compareBuilds(mine, activeStage(mine), guide, activeStage(guide));
    expect(strict.issues).toMatchObject({ skills: 1, gemLevels: 1, items: 1 });
    const lenient = compareBuilds(mine, activeStage(mine), guide, activeStage(guide), {
      lenientItems: true,
    });
    // 2 of the guide ring's 4 stat types: not behind for a real character
    expect(lenient.items[0]).toMatchObject({ matchedStats: 2, issue: false });
    expect(lenient.issues.items).toBe(0);
  });
});
