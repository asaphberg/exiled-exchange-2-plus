/**
 * Path of Exile 2 build planner files (".build", JSON), as exported by
 * Mobalytics "Download Build File" (a ZIP with one file per build variant).
 */
import { ITEM_BY_REF } from "@/assets/data";
import { isZip, readZip } from "./zip";
import { parseLevelRange, statKey } from "./pob-build";
import type {
  PobBuild,
  PobGem,
  PobItem,
  PobItemSet,
  PobModLine,
  PobSkillSet,
  PobSpec,
} from "./pob-build";

export interface PlannerBuild {
  name?: string;
  author?: string;
  link?: string;
  ascendancy?: string;
  skills?: Array<{
    id: string;
    level_interval?: [number, number];
    support_skills?: Array<{ id: string }>;
  }>;
  inventory_slots?: Array<{
    additional_text?: string;
    inventory_id: string;
    level_interval?: [number, number];
    slot_x?: number;
    slot_y?: number;
  }>;
  passives?: Array<{ id: string; weapon_set?: number }>;
}

export interface GuideLookups {
  /** "SupportGemPrimalArmamentTwo" -> "Elemental Armament II" */
  gemNames: Record<string, string>;
  /** "attack_speed25" -> passive node hash */
  treeIds: Record<string, number>;
}

/** Reads a .build file or a ZIP of them; variants sorted by level. */
export async function readPlannerFile(
  name: string,
  bytes: Uint8Array,
): Promise<PlannerBuild[]> {
  const files = isZip(bytes)
    ? (await readZip(bytes)).filter((e) => /\.build$/i.test(e.name))
    : [{ name, data: bytes }];
  const decoder = new TextDecoder("utf-8");
  const builds = files.map((file) => {
    const build = JSON.parse(decoder.decode(file.data)) as PlannerBuild;
    if (!build.name) build.name = file.name.replace(/\.build$/i, "");
    return build;
  });
  if (!builds.length) throw new Error("no-build-files");
  return builds
    .map((build, idx) => ({ build, idx }))
    .sort(
      (a, b) =>
        (parseLevelRange(a.build.name!)?.[0] ?? a.idx) -
          (parseLevelRange(b.build.name!)?.[0] ?? b.idx) || a.idx - b.idx,
    )
    .map((entry) => entry.build);
}

/** Last path segment of a gem id: "Metadata/Items/Gem/SupportGemRearm" -> "SupportGemRearm". */
export function gemIdTail(id: string) {
  return id.split("/").pop() ?? id;
}

const ROMAN = ["", "I", "II", "III", "IV", "V"];

/** Display name of a gem id, from PoB's data or made from the id itself. */
export function gemDisplayName(id: string, gemNames: Record<string, string>) {
  const tail = gemIdTail(id);
  if (gemNames[tail]) return gemNames[tail];
  let tier = "";
  let base = tail
    .replace(/^SkillGemAscendancy/, "")
    .replace(/^SkillGem/, "")
    .replace(/^SupportGem/, "");
  const m = /(Two|Three|Four)$/.exec(base);
  if (m) {
    tier = ` ${ROMAN[{ Two: 2, Three: 3, Four: 4 }[m[1]]!]}`;
    base = base.slice(0, -m[1].length);
  }
  const words = base.replace(/([a-z])([A-Z])/g, "$1 $2").trim().split(" ");
  const small = new Set(["Of", "The", "And", "To", "A", "In", "On", "With"]);
  return (
    words.map((w, i) => (i > 0 && small.has(w) ? w.toLowerCase() : w)).join(" ") +
    tier
  );
}

/** Build planner inventory ids -> Path of Building slot names. */
export function plannerSlotName(inventoryId: string, slotX = 0): string {
  const map: Record<string, string> = {
    // "Weapon2"/"Offhand2" are the second weapon set (weapon swap)
    Weapon1: "Weapon 1",
    Offhand1: "Weapon 2",
    Weapon2: "Weapon 1 Swap",
    Offhand2: "Weapon 2 Swap",
    Helm1: "Helmet",
    BodyArmour1: "Body Armour",
    Gloves1: "Gloves",
    Boots1: "Boots",
    Amulet1: "Amulet",
    Belt1: "Belt",
    Ring1: "Ring 1",
    Ring2: "Ring 2",
  };
  if (map[inventoryId]) return map[inventoryId];
  if (inventoryId.startsWith("Flask")) return `Flask ${slotX + 1}`;
  if (inventoryId.startsWith("Charm")) return `Charm ${slotX + 1}`;
  return inventoryId.replace(/(\d+)$/, " $1").replace(/([a-z])([A-Z])/g, "$1 $2");
}

function plannerItem(
  id: string,
  text: string,
  minLevel: number | undefined,
): PobItem {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const base = lines[0] ?? "";
  const mods: PobModLine[] = lines.slice(1).map((line) => {
    const clean = line.replace(/^\d+[.)]\s*/, "");
    return { text: clean, key: statKey(clean), kind: "explicit" };
  });
  let isUnique = false;
  try {
    isUnique = Boolean(ITEM_BY_REF("UNIQUE", base)?.length);
  } catch {}
  return {
    id,
    rarity: isUnique ? "UNIQUE" : "RARE",
    name: base,
    base,
    mods,
    corrupted: false,
    minLevel,
  };
}

/** Converts the variants into one build with a stage (loadout) per variant. */
export function plannerToPobBuild(
  variants: PlannerBuild[],
  lookups: GuideLookups,
): PobBuild {
  const skillSets: PobSkillSet[] = [];
  const itemSets: PobItemSet[] = [];
  const specs: PobSpec[] = [];
  const items: Record<string, PobItem> = {};

  variants.forEach((variant, idx) => {
    const id = String(idx + 1);
    const title = variant.name ?? `#${idx + 1}`;

    skillSets.push({
      id,
      title,
      groups: (variant.skills ?? []).map((skill) => {
        const active: PobGem = {
          name: gemDisplayName(skill.id, lookups.gemNames),
          gemId: skill.id,
          minLevel: skill.level_interval?.[0],
          skillId: "",
          level: 0,
          quality: 0,
          enabled: true,
          isSupport: false,
        };
        const supports: PobGem[] = (skill.support_skills ?? []).map((s) => ({
          name: gemDisplayName(s.id, lookups.gemNames),
          gemId: s.id,
          skillId: "",
          level: 0,
          quality: 0,
          enabled: true,
          isSupport: true,
        }));
        return { label: "", slot: "", enabled: true, gems: [active, ...supports] };
      }),
    });

    const slots: Record<string, string> = {};
    for (const slot of variant.inventory_slots ?? []) {
      if (!slot.additional_text) continue;
      const slotName = plannerSlotName(slot.inventory_id, slot.slot_x);
      const itemId = `${id}:${slotName}`;
      items[itemId] = plannerItem(
        itemId,
        slot.additional_text,
        slot.level_interval?.[0],
      );
      slots[slotName] = itemId;
    }
    itemSets.push({ id, title, slots });

    const nodes: number[] = [];
    let unmapped = 0;
    for (const passive of variant.passives ?? []) {
      const hash = lookups.treeIds[passive.id];
      if (hash) nodes.push(hash);
      else unmapped++;
    }
    specs.push({
      id,
      title,
      // the planner names the ascendancy differently from PoB: not compared
      classId: "",
      ascendClassId: "",
      nodes,
      unmapped,
    });
  });

  const ascendancy = variants[0]?.ascendancy ?? "";
  return {
    className: ascendancy.replace(/\d+$/, ""),
    ascendClassName: "",
    level: 0,
    stats: {},
    skillSets,
    activeSkillSet: skillSets[skillSets.length - 1]?.id ?? "1",
    items,
    itemSets,
    activeItemSet: itemSets[itemSets.length - 1]?.id ?? "1",
    specs,
    activeSpec: specs[specs.length - 1]?.id ?? "1",
    notes: variants[0]?.link ?? "",
  };
}
