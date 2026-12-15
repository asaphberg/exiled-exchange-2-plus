import { child, childrenNamed, parseXml, XmlNode } from "./xml";

export interface PobGem {
  name: string;
  /** game id, e.g. "Metadata/Items/Gems/SupportGemPrimalArmamentTwo" */
  gemId?: string;
  /** guide only: use it from this character level on */
  minLevel?: number;
  /** image URL, when the source has it (official API) */
  icon?: string;
  skillId: string;
  level: number;
  quality: number;
  enabled: boolean;
  isSupport: boolean;
}

export interface PobSkillGroup {
  label: string;
  slot: string;
  enabled: boolean;
  gems: PobGem[];
}

export interface PobSkillSet {
  id: string;
  title: string;
  groups: PobSkillGroup[];
}

export interface PobModLine {
  /** text as shown in game, ranges resolved */
  text: string;
  /** "+# to maximum Life" style key to compare stats */
  key: string;
  kind: "implicit" | "explicit" | "rune" | "enchant";
  affix?: "prefix" | "suffix";
  crafted?: boolean;
  fractured?: boolean;
  desecrated?: boolean;
}

export interface PobItem {
  id: string;
  rarity: string;
  name: string;
  base: string;
  itemLevel?: number;
  quality?: number;
  mods: PobModLine[];
  corrupted: boolean;
  /** guide only: wear it from this character level on */
  minLevel?: number;
  /** image URL, when the source has it (official API) */
  icon?: string;
  /** skills the item grants ("Grants Skill: Level 13 Blazing Vortex") */
  grantedSkills?: Array<{ name: string; level: number }>;
}

export interface PobItemSet {
  id: string;
  title: string;
  /** slot name ("Helmet", "Weapon 1", "Ring 2", ...) -> item id */
  slots: Record<string, string>;
}

export interface PobSpec {
  id: string;
  title: string;
  classId: string;
  ascendClassId: string;
  nodes: number[];
  /** guide passives that could not be matched to tree nodes */
  unmapped?: number;
}

export interface PobBuild {
  className: string;
  ascendClassName: string;
  level: number;
  stats: Record<string, number>;
  skillSets: PobSkillSet[];
  activeSkillSet: string;
  items: Record<string, PobItem>;
  itemSets: PobItemSet[];
  activeItemSet: string;
  specs: PobSpec[];
  activeSpec: string;
  notes: string;
}

/** A guide "stage" (PoB loadout): skill set + item set + tree with the same title. */
export interface PobStage {
  key: string;
  title: string;
  /** character levels this stage is for, read from titles like "lvl 15-30" */
  levelRange?: [number, number];
  skillSetId?: string;
  itemSetId?: string;
  specId?: string;
}

const num = (value: string | undefined, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

export function parsePobBuild(xmlText: string): PobBuild {
  const doc = parseXml(xmlText);
  const root =
    child(doc, "PathOfBuilding2") ?? child(doc, "PathOfBuilding") ?? undefined;
  if (!root) throw new Error("not-a-pob-build");

  const buildNode = child(root, "Build");
  const stats: Record<string, number> = {};
  for (const stat of childrenNamed(buildNode, "PlayerStat")) {
    const value = Number(stat.attrs.value);
    if (stat.attrs.stat && Number.isFinite(value)) {
      stats[stat.attrs.stat] = value;
    }
  }

  const skillsNode = child(root, "Skills");
  const skillSets = childrenNamed(skillsNode, "SkillSet").map(parseSkillSet);
  // old builds keep the groups directly under <Skills>
  if (!skillSets.length && skillsNode) {
    skillSets.push(parseSkillSet({ ...skillsNode, attrs: { id: "1" } }));
  }

  const itemsNode = child(root, "Items");
  const items: Record<string, PobItem> = {};
  for (const itemNode of childrenNamed(itemsNode, "Item")) {
    const item = parsePobItem(itemNode.attrs.id ?? "", itemNode.text);
    if (item) items[item.id] = item;
  }
  const itemSets = childrenNamed(itemsNode, "ItemSet").map((set) => {
    const slots: Record<string, string> = {};
    for (const slot of childrenNamed(set, "Slot")) {
      if (slot.attrs.itemId && slot.attrs.itemId !== "0") {
        slots[slot.attrs.name] = slot.attrs.itemId;
      }
    }
    return { id: set.attrs.id ?? "", title: set.attrs.title ?? "", slots };
  });

  const treeNode = child(root, "Tree");
  const specs = childrenNamed(treeNode, "Spec").map((spec, idx) => ({
    id: String(idx + 1),
    title: spec.attrs.title ?? "",
    classId: spec.attrs.classId ?? "",
    ascendClassId: spec.attrs.ascendClassId ?? "",
    nodes: (spec.attrs.nodes ?? "")
      .split(",")
      .map((n) => Number(n))
      .filter((n) => Number.isFinite(n) && n > 0),
  }));

  return {
    className: buildNode?.attrs.className ?? "",
    ascendClassName: buildNode?.attrs.ascendClassName ?? "",
    level: num(buildNode?.attrs.level, 1),
    stats,
    skillSets,
    activeSkillSet: skillsNode?.attrs.activeSkillSet ?? "1",
    items,
    itemSets,
    activeItemSet: itemsNode?.attrs.activeItemSet ?? itemSets[0]?.id ?? "1",
    specs,
    activeSpec: treeNode?.attrs.activeSpec ?? "1",
    notes: child(root, "Notes")?.text.trim() ?? "",
  };
}

function parseSkillSet(node: XmlNode): PobSkillSet {
  return {
    id: node.attrs.id ?? "1",
    title: node.attrs.title ?? "",
    groups: childrenNamed(node, "Skill").map((skill) => ({
      label: skill.attrs.label ?? "",
      slot: skill.attrs.slot ?? "",
      enabled: skill.attrs.enabled !== "false",
      gems: childrenNamed(skill, "Gem").map((gem) => {
        const ids = `${gem.attrs.skillId ?? ""} ${gem.attrs.gemId ?? ""}`;
        return {
          name: gem.attrs.nameSpec ?? "",
          gemId: gem.attrs.gemId || undefined,
          skillId: gem.attrs.skillId ?? "",
          level: num(gem.attrs.level, 1),
          quality: num(gem.attrs.quality, 0),
          enabled: gem.attrs.enabled !== "false",
          isSupport: /support/i.test(ids),
        };
      }),
    })),
  };
}

/** "(10-20)" ranges resolved with PoB's {range:x} (0..1), default to the middle. */
export function applyRange(line: string, range = 0.5): string {
  return line.replace(
    /\((-?[\d.]+)-(-?[\d.]+)\)/g,
    (_, minStr: string, maxStr: string) => {
      const min = Number(minStr);
      const max = Number(maxStr);
      const decimals = Math.max(
        (minStr.split(".")[1] ?? "").length,
        (maxStr.split(".")[1] ?? "").length,
      );
      const value = min + (max - min) * range;
      return decimals ? value.toFixed(decimals) : String(Math.round(value));
    },
  );
}

/** Numbers and ranges become "#", to compare the same stat with different rolls. */
export function statKey(text: string): string {
  return text
    .replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, "#")
    .replace(/[+-]?\d+(\.\d+)?/g, "#")
    .replace(/\+#/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const HEADER_LINE =
  /^(Base Type Id|Charm Slots|Spirit|Armour|Evasion|Energy Shield|Ward|Runic Ward|Unique ID|League|Unreleased|Crafted|Prefix|Suffix|Catalyst|CatalystQuality|Cluster Jewel Skill|Cluster Jewel Node Count|Talisman Tier|Item Level|Version|Selected Version|Base Variant|Selected Base Variant|Variant|Selected Variant|Selected Variant Group|Has Alt Variant.*|Selected Alt Variant.*|Allow Duplicate Variants|Quality|Sockets|Rune|LevelReq|Radius|Limited to|Requires Class.*|Requires.*|Item Class):/;

/** Parses the item text PoB stores in the build file. */
export function parsePobItem(id: string, raw: string): PobItem | undefined {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length || !lines[0].startsWith("Rarity:")) return undefined;

  const rarity = lines[0].slice("Rarity:".length).trim().toUpperCase();
  let idx = 1;
  let name = lines[idx++] ?? "";
  let base = name;
  if (
    (rarity === "RARE" || rarity === "UNIQUE" || rarity === "RELIC") &&
    lines[idx] &&
    !HEADER_LINE.test(lines[idx]) &&
    !lines[idx].startsWith("Implicits:")
  ) {
    base = lines[idx++];
  } else {
    name = base;
  }

  let itemLevel: number | undefined;
  let quality: number | undefined;
  let implicitCount = 0;
  const grantedSkills: Array<{ name: string; level: number }> = [];
  const readGrant = (line: string) => {
    const m = /^(?:\{[^}]*\})*Grants Skill: Level (\d+) (.+)$/.exec(line);
    if (m) grantedSkills.push({ name: m[2].trim(), level: Number(m[1]) });
    return Boolean(m);
  };
  for (; idx < lines.length; idx++) {
    const line = lines[idx];
    if (readGrant(line)) continue;
    if (line.startsWith("Implicits:")) {
      implicitCount = Number(line.slice("Implicits:".length)) || 0;
      idx++;
      break;
    }
    if (line.startsWith("Item Level:")) itemLevel = Number(line.slice(11));
    if (line.startsWith("Quality:")) quality = Number(line.slice(8));
  }

  const mods: PobModLine[] = [];
  let corrupted = false;
  let modIndex = 0;
  for (; idx < lines.length; idx++) {
    const line = lines[idx];
    if (line === "Corrupted" || line === "Twice Corrupted") {
      corrupted = true;
      continue;
    }
    if (line === "Mirrored" || line === "Sanctified") continue;
    if (readGrant(line)) continue;

    const tags = new Set<string>();
    let range: number | undefined;
    let text = line;
    for (;;) {
      const m = /^\{([^}]*)\}/.exec(text);
      if (!m) break;
      const tag = m[1];
      if (tag.startsWith("range:")) range = Number(tag.slice(6));
      else tags.add(tag.split(":")[0]);
      text = text.slice(m[0].length);
    }
    const isImplicitArea = modIndex < implicitCount;
    modIndex++;
    if (!text) continue;

    const kind: PobModLine["kind"] = tags.has("rune")
      ? "rune"
      : tags.has("enchant")
        ? "enchant"
        : isImplicitArea
          ? "implicit"
          : "explicit";
    mods.push({
      text: applyRange(text, range),
      key: statKey(text),
      kind,
      affix: tags.has("prefix")
        ? "prefix"
        : tags.has("suffix")
          ? "suffix"
          : undefined,
      crafted: tags.has("crafted") || undefined,
      fractured: tags.has("fractured") || undefined,
      desecrated: tags.has("desecrated") || undefined,
    });
  }

  return {
    id,
    rarity,
    name,
    base,
    itemLevel,
    quality,
    mods,
    corrupted,
    ...(grantedSkills.length ? { grantedSkills } : {}),
  };
}

/** "lvl 15-30" -> [15, 30], "lvl 52+" -> [52, 100]; only titles about levels. */
export function parseLevelRange(title: string): [number, number] | undefined {
  if (!/\b(lvl|level|lv|nível|nivel)\b/i.test(title)) return undefined;
  const range = /(\d+)\s*-\s*(\d+)/.exec(title);
  if (range) return [Number(range[1]), Number(range[2])];
  const plus = /(\d+)\s*\+/.exec(title);
  if (plus) return [Number(plus[1]), 100];
  return undefined;
}

/** The stage whose level range holds the character level (or the closest below). */
export function stageForLevel(stages: PobStage[], level: number) {
  const ranged = stages.filter((s) => s.levelRange);
  if (!ranged.length) return undefined;
  return (
    ranged.find((s) => level >= s.levelRange![0] && level <= s.levelRange![1]) ??
    [...ranged].reverse().find((s) => level >= s.levelRange![0]) ??
    ranged[0]
  );
}

/** Guide stages: PoB loadouts are sets that share the same title. */
export function listStages(build: PobBuild): PobStage[] {
  const titles: string[] = [];
  const add = (title: string) => {
    if (!titles.includes(title)) titles.push(title);
  };
  build.specs.forEach((s) => add(s.title));
  build.skillSets.forEach((s) => add(s.title));
  build.itemSets.forEach((s) => add(s.title));

  // without titles, pair the sets by position
  const named = titles.filter(Boolean);
  if (!named.length) {
    const count = Math.max(
      build.specs.length,
      build.skillSets.length,
      build.itemSets.length,
      1,
    );
    return Array.from({ length: count }, (_, i) => ({
      key: String(i),
      title: `#${i + 1}`,
      levelRange: undefined,
      skillSetId: build.skillSets[i]?.id,
      itemSetId: build.itemSets[i]?.id,
      specId: build.specs[i]?.id,
    }));
  }

  // a stage without its own set keeps the last one of an earlier stage
  // (leveling guides often have more tree stages than gem setups)
  let skillSetId: string | undefined;
  let itemSetId: string | undefined;
  let specId: string | undefined;
  return named.map((title) => {
    skillSetId =
      build.skillSets.find((s) => s.title === title)?.id ?? skillSetId;
    itemSetId = build.itemSets.find((s) => s.title === title)?.id ?? itemSetId;
    specId = build.specs.find((s) => s.title === title)?.id ?? specId;
    return {
      key: title,
      title,
      skillSetId,
      itemSetId,
      specId,
      levelRange: parseLevelRange(title),
    };
  });
}

/** The sets that are active in the file (for the player's character). */
export function activeStage(build: PobBuild): PobStage {
  return {
    key: "active",
    title: "",
    skillSetId: build.activeSkillSet,
    itemSetId: build.activeItemSet,
    specId: build.activeSpec,
  };
}
