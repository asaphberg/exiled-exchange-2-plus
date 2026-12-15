import type {
  PobBuild,
  PobGem,
  PobItem,
  PobSkillGroup,
  PobStage,
} from "./pob-build";

export type SupportStatus = "ok" | "low-tier" | "missing" | "extra";

export interface SkillComparison {
  name: string;
  guide?: PobGem;
  mine?: PobGem;
  /** "later": the guide uses it only from a level above yours */
  status: "ok" | "missing" | "low-level" | "low-quality" | "later";
  supports: Array<{
    name: string;
    status: SupportStatus;
    guide?: PobGem;
    mine?: PobGem;
  }>;
}

export interface ItemComparison {
  slot: string;
  guide?: PobItem;
  mine?: PobItem;
  status:
    | "ok"
    | "missing"
    | "different-unique"
    | "missing-stats"
    | "extra"
    | "later";
  /** stat lines the guide item has and yours does not (rares/magic) */
  missingStats: string[];
  matchedStats: number;
  /** every stat the guide asks for, in its order, and whether yours has it */
  stats: Array<{ text: string; have: boolean }>;
  /** counts as something to improve */
  issue: boolean;
}

export interface StatComparison {
  stat: string;
  mine?: number;
  guide?: number;
}

export interface BuildComparison {
  skills: SkillComparison[];
  extraSkills: string[];
  items: ItemComparison[];
  tree: {
    /** undefined when the guide does not say (build planner files) */
    sameClass?: boolean;
    sameAscendancy?: boolean;
    guideNodes: number;
    myNodes: number;
    missing: number;
    extra: number;
    /** guide points that could not be matched to tree nodes */
    guideUnmapped: number;
  };
  stats: StatComparison[];
  issues: {
    /** skills of the guide you do not use */
    skills: number;
    /** skills you use at a lower gem level or quality than the guide */
    gemLevels: number;
    supports: number;
    items: number;
    tree: number;
  };
}

/** Stats shown in the comparison, in this order (PoB names). */
export const COMPARED_STATS = [
  "FullDPS",
  "CombinedDPS",
  "TotalDPS",
  "Life",
  "EnergyShield",
  "Mana",
  "Spirit",
  "TotalEHP",
  "Armour",
  "Evasion",
  "FireResist",
  "ColdResist",
  "LightningResist",
  "ChaosResist",
  "EffectiveMovementSpeedMod",
  "Str",
  "Dex",
  "Int",
];

const SLOT_ORDER = [
  "Weapon 1",
  "Weapon 2",
  "Weapon 1 Swap",
  "Weapon 2 Swap",
  "Helmet",
  "Body Armour",
  "Gloves",
  "Boots",
  "Amulet",
  "Ring 1",
  "Ring 2",
  "Belt",
  "Flask 1",
  "Flask 2",
  "Charm 1",
  "Charm 2",
  "Charm 3",
];

const norm = (name: string) => name.trim().toLowerCase();

const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5 };

/**
 * "Rapid Attacks III" -> { base: "rapid attacks", tier: 3 }.
 * A name without a tier counts as tier 1, like a game id without "Two"/"Three".
 */
export function supportTier(name: string) {
  const m = /^(.*?)\s+(i{1,3}|iv|v)$/i.exec(name.trim());
  if (!m) return { base: norm(name), tier: 1 };
  return { base: norm(m[1]), tier: ROMAN[m[2].toLowerCase()] };
}

const ID_TIER: Record<string, number> = { Two: 2, Three: 3, Four: 4 };

/** "Metadata/Items/Gems/SupportGemPrimalArmamentTwo" -> { base: "supportgemprimalarmament", tier: 2 } */
export function gemIdTier(gemId: string) {
  const tail = gemId.split("/").pop() ?? gemId;
  const m = /^(.*?)(Two|Three|Four)$/.exec(tail);
  if (!m) return { base: tail.toLowerCase(), tier: 1 };
  return { base: m[1].toLowerCase(), tier: ID_TIER[m[2]] };
}

/** Same gem (any tier)? Uses game ids when both sides have them. */
function sameGemBase(a: PobGem, b: PobGem) {
  if (a.gemId && b.gemId) return gemIdTier(a.gemId).base === gemIdTier(b.gemId).base;
  return supportTier(a.name).base === supportTier(b.name).base;
}

function sameGemExact(a: PobGem, b: PobGem) {
  if (a.gemId && b.gemId) {
    const ta = gemIdTier(a.gemId);
    const tb = gemIdTier(b.gemId);
    return ta.base === tb.base && ta.tier === tb.tier;
  }
  return norm(a.name) === norm(b.name);
}

function tierOf(gem: PobGem) {
  return gem.gemId ? gemIdTier(gem.gemId).tier : supportTier(gem.name).tier;
}

function activeGem(group: PobSkillGroup) {
  return group.gems.find((g) => !g.isSupport && g.name);
}

function groupsOf(build: PobBuild, skillSetId?: string) {
  const set =
    build.skillSets.find((s) => s.id === skillSetId) ?? build.skillSets[0];
  return (set?.groups ?? []).filter((g) => g.enabled && g.gems.length);
}

function itemsOf(build: PobBuild, itemSetId?: string) {
  const set = build.itemSets.find((s) => s.id === itemSetId) ?? build.itemSets[0];
  const slots: Record<string, PobItem> = {};
  for (const [slot, itemId] of Object.entries(set?.slots ?? {})) {
    const item = build.items[itemId];
    if (item) slots[slot] = item;
  }
  return slots;
}

/**
 * Skills granted by equipped items ("Grants Skill: Level 13 Blazing Vortex")
 * that the build's skill list does not have: Path of Building does not
 * always save them there.
 */
function withGrantedSkills(
  groups: PobSkillGroup[],
  items: Record<string, PobItem>,
): PobSkillGroup[] {
  const have = new Set(
    groups.flatMap((g) => g.gems.filter((gem) => !gem.isSupport).map((gem) => norm(gem.name))),
  );
  const added: PobSkillGroup[] = [];
  for (const [slot, item] of Object.entries(items)) {
    for (const skill of item.grantedSkills ?? []) {
      if (have.has(norm(skill.name))) continue;
      have.add(norm(skill.name));
      added.push({
        label: "",
        slot,
        enabled: true,
        gems: [
          {
            name: skill.name,
            skillId: "",
            level: skill.level,
            quality: 0,
            enabled: true,
            isSupport: false,
          },
        ],
      });
    }
  }
  return [...groups, ...added];
}

function specOf(build: PobBuild, specId?: string) {
  return build.specs.find((s) => s.id === specId) ?? build.specs[0];
}

/**
 * Charms and flasks can sit in any of their slots: put yours in the slot where
 * the guide has the same base, so "Charm 1" vs "Charm 2" order does not matter.
 */
/**
 * What kind of flask or charm an item is, without its magic affixes or tier:
 * "Sprouting Thawing Charm of the Copious" -> "thawing charm",
 * "Novice's Transcendent Life Flask of the Bottomless" -> "life flask".
 */
export function itemKind(base: string) {
  return norm(base.replace(/ of .+$/i, ""))
    .split(" ")
    .slice(-2)
    .join(" ");
}

function pairInterchangeable(
  mine: Record<string, PobItem>,
  guide: Record<string, PobItem>,
) {
  for (const kind of ["Charm ", "Flask "]) {
    for (const [slot, wanted] of Object.entries(guide)) {
      if (!slot.startsWith(kind)) continue;
      const base = itemKind(wanted.base);
      if (mine[slot] && itemKind(mine[slot].base) === base) continue;
      const other = Object.keys(mine).find(
        (s) =>
          s !== slot &&
          s.startsWith(kind) &&
          itemKind(mine[s].base) === base &&
          // do not take it from a slot where the guide wants that same base
          itemKind(guide[s]?.base ?? "") !== base,
      );
      if (!other) continue;
      const moved = mine[other];
      if (mine[slot]) mine[other] = mine[slot];
      else delete mine[other];
      mine[slot] = moved;
    }
  }
  return mine;
}

/**
 * Guide data often writes a weapon's "Adds # to # Fire Damage" for rings and
 * gloves, which actually roll "Adds # to # Fire Damage to Attacks" (and the
 * other way round on weapons): both count as the same stat there.
 */
export function equivalentStatKeys(slot: string, key: string): string[] {
  const weapon = slot.startsWith("Weapon");
  if (!weapon && /^adds # to # \w+ damage$/i.test(key)) {
    return [key, `${key} to attacks`];
  }
  if (weapon && /^adds # to # \w+ damage to attacks$/i.test(key)) {
    return [key, key.replace(/ to attacks$/i, "")];
  }
  return [key];
}

export interface CompareOptions {
  /**
   * The guide is a real character (a Path of Building build) rather than a
   * plan: its rares have many rolled stats, so an item only counts as behind
   * when it has fewer than half of their stat types.
   */
  lenientItems?: boolean;
}

export function compareBuilds(
  mine: PobBuild,
  mineStage: PobStage,
  guide: PobBuild,
  guideStage: PobStage,
  options: CompareOptions = {},
): BuildComparison {
  const myLevel = mine.level;
  const notYet = (minLevel?: number) =>
    minLevel !== undefined && myLevel > 0 && minLevel > myLevel;

  // --- skills and supports ---
  const myGroups = withGrantedSkills(
    groupsOf(mine, mineStage.skillSetId),
    itemsOf(mine, mineStage.itemSetId),
  );
  const guideGroups = withGrantedSkills(
    groupsOf(guide, guideStage.skillSetId),
    itemsOf(guide, guideStage.itemSetId),
  );
  const usedMine = new Set<PobSkillGroup>();

  const skills: SkillComparison[] = [];
  for (const group of guideGroups) {
    const gem = activeGem(group);
    if (!gem) continue;
    const myGroup = myGroups.find(
      (g) => !usedMine.has(g) && g.gems.some((x) => !x.isSupport && sameGemExact(x, gem)),
    );
    if (myGroup) usedMine.add(myGroup);
    const myGem = myGroup?.gems.find((x) => !x.isSupport && sameGemExact(x, gem));

    const guideSupports = group.gems.filter((g) => g.isSupport && g.name);
    const mySupports = (myGroup?.gems ?? []).filter((g) => g.isSupport && g.name);
    // same support with another tier (I/II/III) counts as the same support
    const usedSupports = new Set<PobGem>();
    const supports: SkillComparison["supports"] = guideSupports.map((s) => {
      const match =
        mySupports.find((m) => !usedSupports.has(m) && sameGemExact(m, s)) ??
        mySupports.find((m) => !usedSupports.has(m) && sameGemBase(m, s));
      if (match) usedSupports.add(match);
      let status: SupportStatus = "missing";
      if (match) status = tierOf(match) >= tierOf(s) ? "ok" : "low-tier";
      return {
        name: match && match.name !== s.name ? `${s.name} → ${match.name}` : s.name,
        status,
        guide: s,
        mine: match,
      };
    });
    for (const s of mySupports) {
      if (!usedSupports.has(s)) {
        supports.push({ name: s.name, status: "extra", mine: s });
      }
    }

    let status: SkillComparison["status"] = "ok";
    if (!myGem) status = notYet(gem.minLevel) ? "later" : "missing";
    else if (myGem.level < gem.level) status = "low-level";
    else if (myGem.quality < gem.quality) status = "low-quality";

    skills.push({ name: gem.name, guide: gem, mine: myGem, status, supports });
  }

  // skills the guide does not use at all (not a second copy of one it uses)
  const guideNames = new Set(skills.map((s) => norm(s.name)));
  const extraSkills = [
    ...new Set(
      myGroups
        .filter((g) => !usedMine.has(g))
        .map((g) => activeGem(g)?.name)
        .filter((name): name is string => Boolean(name))
        .filter((name) => !guideNames.has(norm(name))),
    ),
  ];

  // --- items per slot ---
  const guideItems = itemsOf(guide, guideStage.itemSetId);
  const myItems = pairInterchangeable(
    { ...itemsOf(mine, mineStage.itemSetId) },
    guideItems,
  );
  const slots = [...new Set([...Object.keys(guideItems), ...Object.keys(myItems)])];
  slots.sort((a, b) => {
    const ia = SLOT_ORDER.indexOf(a);
    const ib = SLOT_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });

  const items: ItemComparison[] = slots.map((slot) => {
    const g = guideItems[slot];
    const m = myItems[slot];
    const base = { slot, guide: g, mine: m, missingStats: [], matchedStats: 0 };
    if (!g) return { ...base, status: "extra", stats: [], issue: false };

    const wanted = g.mods.filter(
      (mod) => mod.kind === "explicit" || mod.kind === "implicit",
    );
    const myKeys = new Set((m?.mods ?? []).map((mod) => mod.key));
    const stats = wanted.map((mod) => ({
      text: mod.text,
      have: equivalentStatKeys(slot, mod.key).some((k) => myKeys.has(k)),
    }));

    if (!m) {
      const later = notYet(g.minLevel);
      return {
        ...base,
        status: later ? "later" : "missing",
        stats,
        issue: !later,
      };
    }
    if (g.rarity === "UNIQUE") {
      const same = norm(g.name) === norm(m.name);
      return {
        ...base,
        status: same ? "ok" : "different-unique",
        matchedStats: same ? 1 : 0,
        stats: [],
        issue: !same,
      };
    }
    const missingStats = stats.filter((s) => !s.have).map((s) => s.text);
    const matchedStats = wanted.length - missingStats.length;
    return {
      ...base,
      status: missingStats.length ? "missing-stats" : "ok",
      missingStats,
      matchedStats,
      stats,
      issue:
        missingStats.length > 0 &&
        (!options.lenientItems || matchedStats * 2 < wanted.length),
    };
  });

  // --- passive tree ---
  const mySpec = specOf(mine, mineStage.specId);
  const guideSpec = specOf(guide, guideStage.specId);
  const myNodes = new Set(mySpec?.nodes ?? []);
  const guideNodes = new Set(guideSpec?.nodes ?? []);
  // only when both sides say which class they are (PoB build files do)
  const knowsClass = Boolean(guideSpec?.classId && mySpec?.classId);
  const tree = {
    sameClass: knowsClass ? mySpec?.classId === guideSpec?.classId : undefined,
    sameAscendancy: knowsClass
      ? mySpec?.ascendClassId === guideSpec?.ascendClassId
      : undefined,
    guideNodes: guideNodes.size,
    myNodes: myNodes.size,
    missing: [...guideNodes].filter((n) => !myNodes.has(n)).length,
    extra: [...myNodes].filter((n) => !guideNodes.has(n)).length,
    guideUnmapped: guideSpec?.unmapped ?? 0,
  };

  // --- calculated stats ---
  const stats = COMPARED_STATS.filter(
    (stat) => stat in mine.stats || stat in guide.stats,
  ).map((stat) => ({ stat, mine: mine.stats[stat], guide: guide.stats[stat] }));

  return {
    skills,
    extraSkills,
    items,
    tree,
    stats,
    issues: {
      skills: skills.filter((s) => s.status === "missing").length,
      gemLevels: skills.filter(
        (s) => s.status === "low-level" || s.status === "low-quality",
      ).length,
      supports: skills
        .filter((s) => s.status !== "later")
        .reduce(
          (sum, s) =>
            sum +
            s.supports.filter((x) => x.status === "missing" || x.status === "low-tier")
              .length,
          0,
        ),
      items: items.filter((i) => i.issue).length,
      tree: tree.missing,
    },
  };
}
