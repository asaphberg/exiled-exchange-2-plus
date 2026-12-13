/**
 * Turns the AI's upgrade suggestions ("+# to maximum Life" at least 60 on the
 * gloves) into trade searches, without needing searches from the guide.
 */
import { categoryOfBase, type GuideTradeSearch } from "./guide-notes";

export interface UpgradeStat {
  text: string;
  min: number;
}

export interface AiUpgrade {
  slot: string;
  goal: string;
  priority: "high" | "medium" | "low";
  stats: UpgradeStat[];
}

export interface UpgradeTarget extends UpgradeStat {
  /** trade id ("explicit.stat_123"), or undefined when no trade stat matches */
  tradeId?: string;
}

export interface StatResolver {
  /**
   * Trade id of a stat written with # for numbers ("# to maximum Life"),
   * for a weapon or for any other item.
   */
  resolve: (matchStr: string, isWeapon: boolean) => string | undefined;
}

/** "+48 to maximum Life" / "+# to maximum Life" -> "# to maximum Life". */
export function normalizeStatText(text: string) {
  return text
    .replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, "#")
    .replace(/\d+(\.\d+)?/g, "#")
    .replace(/[+]#/g, "#")
    .replace(/\s+/g, " ")
    .trim();
}

const SLOT_CATEGORY: Array<[RegExp, string]> = [
  [/^Helmet/, "armour.helmet"],
  [/^Body Armour/, "armour.chest"],
  [/^Gloves/, "armour.gloves"],
  [/^Boots/, "armour.boots"],
  [/^Amulet/, "accessory.amulet"],
  [/^Ring/, "accessory.ring"],
  [/^Belt/, "accessory.belt"],
  [/^Flask 1/, "flask.life"],
  [/^Flask 2/, "flask.mana"],
  [/^Charm/, "flask.charm"],
];

/** Trade category for a slot; weapons go by the base the character wears. */
export function slotCategory(slot: string, base?: string): string | undefined {
  const fixed = SLOT_CATEGORY.find(([re]) => re.test(slot))?.[1];
  if (fixed) return fixed;
  if (slot.startsWith("Weapon") && base) return categoryOfBase(base);
  return undefined;
}

/** The search that looks for an item with all the upgrade's stats. */
export function buildUpgradeSearch(
  upgrade: AiUpgrade,
  category: string,
  resolver: StatResolver,
): { body: GuideTradeSearch["body"]; targets: UpgradeTarget[] } {
  const isWeapon = category.startsWith("weapon.");
  const targets = upgrade.stats.map<UpgradeTarget>((stat) => ({
    ...stat,
    tradeId: resolver.resolve(normalizeStatText(stat.text), isWeapon),
  }));
  const seen = new Set<string>();
  const filters = targets
    .filter((t) => t.tradeId && !seen.has(t.tradeId) && seen.add(t.tradeId))
    .map((t) => ({
      id: t.tradeId!,
      ...(t.min > 0 ? { value: { min: t.min } } : {}),
    }));
  return {
    body: {
      query: {
        status: { option: "securable" },
        stats: [{ type: "and", filters }],
        filters: {
          type_filters: { filters: { category: { option: category } } },
        },
      },
      sort: { price: "asc" },
    },
    targets,
  };
}
