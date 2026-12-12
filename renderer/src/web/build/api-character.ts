/**
 * Character from the official Path of Exile API (GET /character/poe2/<name>),
 * as Path of Building saves it in "poe_api_response.json" when importing.
 * Unlike PoB's own build file it keeps every gem and item, even the ones
 * PoB does not know yet.
 */
import { statKey } from "./pob-build";
import type { PobBuild, PobGem, PobItem, PobModLine } from "./pob-build";

type ApiMod = string | { description?: string };

export interface ApiGemTab {
  name?: string;
  pages?: Array<{ skillName?: string; stats?: string[] }>;
}

export interface ApiItem {
  icon?: string;
  /** gems: the in-game description */
  secDescrText?: string;
  /** gems: stats per granted skill at the current level */
  gemTabs?: ApiGemTab[];
  ilvl?: number;
  inventoryId?: string;
  x?: number;
  name?: string;
  typeLine?: string;
  baseType?: string;
  rarity?: string;
  frameType?: number;
  support?: boolean;
  corrupted?: boolean;
  properties?: Array<{ name: string; values: Array<[string, number]> }>;
  implicitMods?: ApiMod[];
  explicitMods?: ApiMod[];
  craftedMods?: ApiMod[];
  fracturedMods?: ApiMod[];
  desecratedMods?: ApiMod[];
  runeMods?: ApiMod[];
  enchantMods?: ApiMod[];
  socketedItems?: ApiItem[];
}

export interface ApiCharacter {
  name: string;
  class: string;
  level: number;
  league?: string;
  equipment?: ApiItem[];
  skills?: ApiItem[];
  passives?: {
    hashes?: number[];
    specialisations?: Record<string, number[]>;
  };
}

/** "[Physical|Physical] Damage", "[Strength]" -> plain game text. */
export function cleanMarkup(text: string): string {
  return text
    .replace(/\[([^\]|]+)\|([^\]]+)\]/g, "$2")
    .replace(/\[([^\]]+)\]/g, "$1");
}

function modText(mod: ApiMod) {
  return cleanMarkup(typeof mod === "string" ? mod : (mod.description ?? ""));
}

function numberProp(item: ApiItem, name: string): number | undefined {
  const prop = item.properties?.find((p) => p.name === name);
  const value = prop?.values?.[0]?.[0];
  if (value === undefined) return undefined;
  const n = parseFloat(value.replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : undefined;
}

function toGem(item: ApiItem, isSupport: boolean): PobGem {
  return {
    name: item.typeLine ?? item.baseType ?? "",
    skillId: "",
    level: numberProp(item, "Level") ?? 0,
    quality: numberProp(item, "Quality") ?? 0,
    enabled: true,
    isSupport,
    icon: item.icon,
  };
}

const RARITY: Record<number, string> = {
  0: "NORMAL",
  1: "MAGIC",
  2: "RARE",
  3: "UNIQUE",
};

function toItem(id: string, item: ApiItem): PobItem {
  const mods: PobModLine[] = [];
  const add = (list: ApiMod[] | undefined, kind: PobModLine["kind"]) => {
    for (const mod of list ?? []) {
      const text = modText(mod);
      if (text) mods.push({ text, key: statKey(text), kind });
    }
  };
  add(item.enchantMods, "enchant");
  add(item.runeMods, "rune");
  add(item.implicitMods, "implicit");
  add(item.fracturedMods, "explicit");
  add(item.explicitMods, "explicit");
  add(item.desecratedMods, "explicit");
  add(item.craftedMods, "explicit");

  const base = item.typeLine ?? item.baseType ?? "";
  return {
    id,
    rarity:
      item.rarity?.toUpperCase() ?? RARITY[item.frameType ?? 0] ?? "NORMAL",
    name: item.name || base,
    base: item.baseType ?? base,
    mods,
    corrupted: Boolean(item.corrupted),
    icon: item.icon,
  };
}

/** API inventory ids -> Path of Building slot names. */
export function apiSlotName(item: ApiItem): string | undefined {
  const map: Record<string, string> = {
    Weapon: "Weapon 1",
    Offhand: "Weapon 2",
    Weapon2: "Weapon 1 Swap",
    Offhand2: "Weapon 2 Swap",
    Helm: "Helmet",
    BodyArmour: "Body Armour",
    Gloves: "Gloves",
    Boots: "Boots",
    Amulet: "Amulet",
    Ring: "Ring 1",
    Ring2: "Ring 2",
    Belt: "Belt",
  };
  const id = item.inventoryId ?? "";
  if (map[id]) return map[id];
  if (id === "Flask") {
    // flasks and charms share the belt: x 0-1 flasks, 2+ charms
    const x = item.x ?? 0;
    return /charm/i.test(item.typeLine ?? "") || x >= 2
      ? `Charm ${Math.max(1, x - 1)}`
      : `Flask ${x + 1}`;
  }
  return undefined;
}

export function apiCharacterToPobBuild(
  character: ApiCharacter,
): PobBuild & { characterName: string } {
  const groups = (character.skills ?? []).map((skill) => ({
    label: "",
    slot: "",
    enabled: true,
    gems: [
      toGem(skill, false),
      ...(skill.socketedItems ?? [])
        .filter((s) => s.support !== false)
        .map((s) => toGem(s, true)),
    ],
  }));

  const items: Record<string, PobItem> = {};
  const slots: Record<string, string> = {};
  (character.equipment ?? []).forEach((item, idx) => {
    const slot = apiSlotName(item);
    if (!slot) return;
    const id = String(idx + 1);
    items[id] = toItem(id, item);
    slots[slot] = id;
  });

  const nodes = new Set<number>(character.passives?.hashes ?? []);
  for (const set of Object.values(character.passives?.specialisations ?? {})) {
    for (const hash of set) nodes.add(hash);
  }

  return {
    characterName: character.name,
    className: character.class.replace(/\d+$/, ""),
    ascendClassName: "",
    level: character.level,
    stats: {},
    skillSets: [{ id: "1", title: "", groups }],
    activeSkillSet: "1",
    items,
    itemSets: [{ id: "1", title: "", slots }],
    activeItemSet: "1",
    // the API has no class ids comparable with PoB's: not compared
    specs: [{ id: "1", title: "", classId: "", ascendClassId: "", nodes: [...nodes] }],
    activeSpec: "1",
    notes: "",
  };
}
