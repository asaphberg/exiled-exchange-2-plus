/**
 * The text the AI receives: the character (official game data, with the
 * in-game text of its gems), the guide variant for its level, the exact
 * comparison done by code, and the guide author's notes.
 */
import { cleanMarkup, type ApiCharacter } from "@/web/build/api-character";
import type { BuildComparison, SkillComparison } from "@/web/build/compare";
import type { PobBuild, PobItem, PobStage } from "@/web/build/pob-build";

export interface AnalysisInput {
  character: PobBuild;
  characterName: string;
  /** raw official API character, when that is the source */
  apiCharacter: ApiCharacter | null;
  guide: PobBuild;
  guideTitle: string;
  stage: PobStage | undefined;
  comparison: BuildComparison;
  /** author's text from the guide page (already cleaned) */
  notes: string;
  /** what each of the guide's trade searches looks for (and fixes made) */
  tradeLines: string[];
}

const STAT_LABELS: Array<[string, string, boolean?]> = [
  ["Life", "Life"],
  ["EnergyShield", "Energy Shield"],
  ["Mana", "Mana"],
  ["Spirit", "Spirit"],
  ["TotalEHP", "Effective HP"],
  ["Armour", "Armour"],
  ["Evasion", "Evasion"],
  ["FireResist", "Fire resistance", true],
  ["ColdResist", "Cold resistance", true],
  ["LightningResist", "Lightning resistance", true],
  ["ChaosResist", "Chaos resistance", true],
  ["Str", "Strength"],
  ["Dex", "Dexterity"],
  ["Int", "Intelligence"],
];

function itemLine(item: PobItem) {
  const name =
    item.name === item.base ? item.base : `${item.name}, ${item.base}`;
  const rarity = item.rarity.toLowerCase();
  return `${name} (${rarity}${item.corrupted ? ", corrupted" : ""})`;
}

function supportText(skill: SkillComparison) {
  const parts: string[] = [];
  for (const s of skill.supports) {
    if (s.status === "ok") {
      const mine = s.mine?.name ?? s.name;
      const guide = s.guide?.name ?? s.name;
      parts.push(
        mine === guide
          ? `${mine} (same as guide)`
          : `${mine} (guide uses ${guide}; yours is the same or a higher tier)`,
      );
    } else if (s.status === "missing") parts.push(`${s.name} (MISSING)`);
    else if (s.status === "low-tier") {
      parts.push(
        `${s.mine?.name ?? s.name} (guide uses ${s.guide?.name ?? "a higher tier"})`,
      );
    } else parts.push(`${s.name} (not in guide)`);
  }
  return parts.join("; ");
}

function section(title: string, lines: string[]) {
  return lines.length ? [`## ${title}`, ...lines, ""] : [];
}

function characterHeader(input: AnalysisInput) {
  const c = input.character;
  const api = input.apiCharacter;
  const cls = c.ascendClassName
    ? `${c.className} (${c.ascendClassName})`
    : c.className;
  const lines = [
    `Name: ${input.characterName || "?"}`,
    `Class: ${cls}`,
    `Level: ${c.level}`,
  ];
  if (api?.league) lines.push(`League: ${api.league}`);

  const stats = STAT_LABELS.filter(([key]) => c.stats[key] !== undefined).map(
    ([key, label, pct]) =>
      `${label} ${Math.round(c.stats[key])}${pct ? "%" : ""}`,
  );
  if (stats.length) {
    lines.push(
      `Calculated by Path of Building (it does not know the newest gems, so damage numbers are not available): ${stats.join(", ")}`,
    );
  } else {
    lines.push("No calculated stats are available.");
  }
  return lines;
}

function equipmentLines(input: AnalysisInput) {
  const lines: string[] = [];
  for (const row of input.comparison.items) {
    const head = `- ${row.slot}:`;
    if (!row.mine) {
      lines.push(`${head} EMPTY`);
    } else {
      lines.push(`${head} ${itemLine(row.mine)}`);
      for (const mod of row.mine.mods) {
        lines.push(`  - ${mod.kind}: ${mod.text}`);
      }
    }
    if (row.guide) {
      const wanted = row.stats.length
        ? row.stats
            .map((s) => `${s.text} [${s.have ? "has it" : "MISSING"}]`)
            .join("; ")
        : "no specific stats";
      const from =
        row.status === "later" ? ` (from level ${row.guide.minLevel})` : "";
      lines.push(`  - guide${from}: ${itemLine(row.guide)}: ${wanted}`);
    } else {
      lines.push("  - guide: nothing in this slot");
    }
  }
  return lines;
}

function skillLines(input: AnalysisInput) {
  const lines: string[] = [];
  for (const skill of input.comparison.skills) {
    const mine = skill.mine
      ? `level ${skill.mine.level}${skill.mine.quality ? `, quality ${skill.mine.quality}%` : ""}`
      : "NOT EQUIPPED";
    const guideLevel = skill.guide?.level
      ? `, guide level ${skill.guide.level}`
      : "";
    const later =
      skill.status === "later"
        ? ` (guide adds it at level ${skill.guide?.minLevel})`
        : "";
    lines.push(`- ${skill.name}: ${mine}${guideLevel}${later}`);
    if (skill.supports.length)
      lines.push(`  - supports: ${supportText(skill)}`);
  }
  if (input.comparison.extraSkills.length) {
    lines.push(
      `- Skills the character uses that the guide's gem list does not have: ${input.comparison.extraSkills.join(", ")}`,
    );
  }
  return lines;
}

/** In-game text of the gems the character has (official API only). */
function gemTextLines(api: ApiCharacter | null) {
  if (!api?.skills?.length) return [];
  const lines: string[] = [];
  const supports = new Map<string, string>();
  for (const gem of api.skills) {
    const name = gem.typeLine ?? gem.baseType ?? "?";
    const text = gem.secDescrText ? cleanMarkup(gem.secDescrText) : "";
    lines.push(`- ${name}: ${text}`);
    for (const tab of gem.gemTabs ?? []) {
      for (const page of tab.pages ?? []) {
        const stats = (page.stats ?? []).map(cleanMarkup);
        if (stats.length) {
          lines.push(
            `  - ${page.skillName ?? tab.name ?? name}: ${stats.join("; ")}`,
          );
        }
      }
    }
    for (const support of gem.socketedItems ?? []) {
      const supportName = support.typeLine ?? support.baseType;
      if (supportName && support.secDescrText && !supports.has(supportName)) {
        supports.set(supportName, cleanMarkup(support.secDescrText));
      }
    }
  }
  if (supports.size) {
    lines.push("", "Support gems the character has:");
    for (const [name, text] of supports) lines.push(`- ${name}: ${text}`);
  }
  return lines;
}

function treeLines(input: AnalysisInput) {
  const t = input.comparison.tree;
  const lines = [
    `Guide points the character does not have: ${t.missing}`,
    `Character points outside the guide: ${t.extra}`,
    `Points: character ${t.myNodes}, guide ${t.guideNodes}`,
  ];
  if (t.guideUnmapped) {
    lines.push(
      `${t.guideUnmapped} guide points are new in this version and could not be compared.`,
    );
  }
  if (t.sameClass === false || t.sameAscendancy === false) {
    lines.push("The guide is for another class or ascendancy.");
  }
  return lines;
}

export function buildAnalysisContext(input: AnalysisInput): string {
  const stage = input.stage?.title ?? "";
  const slots = input.comparison.items.map((row) => row.slot);
  const notes = [input.notes, input.guide.notes]
    .filter((n) => n.trim())
    .join("\n\n");

  return [
    "# Character (official game data)",
    ...characterHeader(input),
    "",
    ...section(
      "Equipment, with what the guide asks for in each slot",
      equipmentLines(input),
    ),
    ...section(
      "Skills and supports, compared with the guide",
      skillLines(input),
    ),
    ...section(
      "In-game text of the character's gems",
      gemTextLines(input.apiCharacter),
    ),
    ...section("Passive tree", treeLines(input)),
    `# Guide: ${input.guideTitle}`,
    stage ? `Variant used for this character level: ${stage}` : "",
    "",
    "# Equipment slot names",
    slots.join(", "),
    input.tradeLines.length
      ? [
          "Trade searches from the guide, as the app runs them:",
          ...input.tradeLines.map((l) => `- ${l}`),
        ].join("\n")
      : "No trade searches from the guide.",
    "",
    "# Guide author's notes (third-party text from the guide page)",
    notes
      ? `<guide_notes>\n${notes}\n</guide_notes>`
      : "No notes from the author were provided.",
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}
