/**
 * Guide trade searches sometimes ask for a stat that cannot roll on the item
 * type: a weapon's local "Adds # to # Physical Damage" on a ring (rings get
 * "... to Attacks"), or a weapon's local attack speed on gloves. The app's
 * stat data knows these pairs; this swaps them for the right one.
 */

/** One line of the app's stats data: a stat, or a group of stats. */
export interface StatEntry {
  id?: string;
  ref?: string;
  trade?: { ids: Record<string, string[]> };
  resolve?: { strat: string; test?: unknown[] };
  stats?: StatEntry[];
}

export interface StatData {
  /** the data line that contains this trade id ("explicit.stat_123") */
  byTradeId: (tradeId: string) => StatEntry | undefined;
  /** a single stat with exactly this text */
  byRef: (ref: string) => StatEntry | undefined;
}

export interface SearchFix {
  kind: "swapped" | "removed";
  /** stat text (or trade id when the app does not know it) */
  from: string;
  to?: string;
  reason: "weapon-only" | "not-on-weapons" | "no-listing";
}

interface StatFilter {
  id?: string;
  value?: Record<string, unknown>;
  disabled?: boolean;
}

type SearchBody = {
  query: Record<string, unknown>;
  sort?: Record<string, unknown>;
};

export function searchCategory(body: SearchBody): string | undefined {
  const filters = body.query.filters as
    | { type_filters?: { filters?: { category?: { option?: string } } } }
    | undefined;
  return filters?.type_filters?.filters?.category?.option;
}

export function statFilters(body: SearchBody): StatFilter[] {
  const groups = (body.query.stats ?? []) as Array<{ filters?: StatFilter[] }>;
  return groups.flatMap((g) => g.filters ?? []);
}

/** The data entry of one stat, out of a group line when needed. */
function statOf(entry: StatEntry | undefined, tradeId: string) {
  if (!entry) return undefined;
  if (!entry.stats) return entry;
  return entry.stats.find((s) =>
    Object.values(s.trade?.ids ?? {}).some((ids) => ids.includes(tradeId)),
  );
}

function sameKind(tradeId: string, stat: StatEntry | undefined) {
  const kind = tradeId.split(".")[0];
  return stat?.trade?.ids[kind]?.[0];
}

/**
 * Fixes stats that cannot roll on the searched item category. Searches
 * without a category (a specific charm, for example) are left as they are.
 */
export function fixSearchStats(
  body: SearchBody,
  data: StatData,
): { body: SearchBody; fixes: SearchFix[] } {
  const category = searchCategory(body);
  if (!category) return { body, fixes: [] };
  const isWeapon = category.startsWith("weapon.");
  const fixed = JSON.parse(JSON.stringify(body)) as SearchBody;
  const fixes: SearchFix[] = [];

  for (const group of (fixed.query.stats ?? []) as Array<{
    filters?: StatFilter[];
  }>) {
    const kept: StatFilter[] = [];
    for (const filter of group.filters ?? []) {
      const id = filter.id ?? "";
      if (!id || id.startsWith("pseudo.")) {
        kept.push(filter);
        continue;
      }
      const entry = data.byTradeId(id);
      const stat = statOf(entry, id);

      // groups like "#% increased Attack Speed": local on weapons, global elsewhere
      if (
        entry?.resolve?.strat === "select" &&
        entry.resolve.test?.[0] === "WEAPON" &&
        entry.stats?.length === 2
      ) {
        const right = entry.stats[isWeapon ? 0 : 1];
        const rightId = sameKind(id, right);
        if (rightId && rightId !== id) {
          fixes.push({
            kind: "swapped",
            from: `${stat?.ref ?? id} (${isWeapon ? "global" : "local"})`,
            to: `${right.ref ?? rightId} (${isWeapon ? "local" : "global"})`,
            reason: isWeapon ? "not-on-weapons" : "weapon-only",
          });
          kept.push({ ...filter, id: rightId });
          continue;
        }
      }

      // "Adds # to # X Damage" (weapons) <-> "... to Attacks" (rings, gloves...)
      const statId = stat?.id ?? "";
      const ref = stat?.ref ?? "";
      let counterpart: StatEntry | undefined;
      if (!isWeapon && statId.startsWith("local_minimum_added_")) {
        counterpart = data.byRef(`${ref} to Attacks`);
      } else if (isWeapon && statId.startsWith("attack_minimum_added_")) {
        counterpart = data.byRef(ref.replace(/ to Attacks$/, ""));
      }
      const counterpartId = sameKind(id, counterpart);
      if (counterpart && counterpartId) {
        fixes.push({
          kind: "swapped",
          from: ref,
          to: counterpart.ref,
          reason: isWeapon ? "not-on-weapons" : "weapon-only",
        });
        kept.push({ ...filter, id: counterpartId });
        continue;
      }

      // other weapon-only stats have nothing to turn into on armour/jewellery
      if (
        !isWeapon &&
        statId.startsWith("local_") &&
        /damage|attack_speed|critical|accuracy|weapon_range/.test(statId)
      ) {
        fixes.push({ kind: "removed", from: ref || id, reason: "weapon-only" });
        continue;
      }
      kept.push(filter);
    }
    group.filters = kept;
  }
  return { body: fixed, fixes };
}

/** The same search without one stat filter. */
export function withoutStat(body: SearchBody, tradeId: string): SearchBody {
  const copy = JSON.parse(JSON.stringify(body)) as SearchBody;
  for (const group of (copy.query.stats ?? []) as Array<{
    filters?: StatFilter[];
  }>) {
    group.filters = (group.filters ?? []).filter((f) => f.id !== tradeId);
  }
  return copy;
}

/** The same search with only one stat filter (to test if it can exist). */
export function onlyStat(body: SearchBody, tradeId: string): SearchBody {
  const copy = JSON.parse(JSON.stringify(body)) as SearchBody;
  copy.query.stats = [
    {
      type: "and",
      filters: statFilters(body)
        .filter((f) => f.id === tradeId)
        .map((f) => ({ id: f.id })),
    },
  ];
  return copy;
}
