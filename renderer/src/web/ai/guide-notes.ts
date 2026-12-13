/**
 * The text of a build guide page saved as Markdown (for example with
 * crawl4ai from Mobalytics): keeps what the author wrote, drops images,
 * ads, comments and page chrome, and collects the trade searches the
 * author linked for each equipment slot.
 */

export interface GuideTradeSearch {
  /** generic slot: "Weapon 1", "Helmet", "Ring", "Charm", "Flask 1", ... */
  slot: string;
  /** what the search asks for, e.g. "Clay Trap" or "accessory.ring" */
  label: string;
  /** body for POST /api/trade2/search: { query, sort } */
  body: { query: Record<string, unknown>; sort?: Record<string, unknown> };
  /**
   * The base the author named ("Clay Trap") when the search was widened to
   * the whole item category: a starter base often cannot roll the higher
   * level affixes the guide asks for.
   */
  base?: string;
}

export interface GuideNotes {
  text: string;
  trade: GuideTradeSearch[];
}

const MAX_TEXT = 30_000;

/** Sections that are not the author's writing. */
const DROP_SECTIONS = [
  /^comments\b/i,
  /^live seasonal characters/i,
  /^video guide/i,
  /^build planner export/i,
];

const JUNK_LINES = new Set(
  [
    "menu",
    "track build",
    "track",
    "focus mode",
    "share",
    "follow",
    "expand priority",
    "collapse skills",
    "remove ads",
    "advertisement",
    "verified",
    "live",
    "reply",
    "replyshare",
    "show more comments",
  ].map((s) => s.toLowerCase()),
);

const JUNK_PREFIXES = [
  "track build",
  "remove all ads",
  "to pick up a draggable item",
  "use your favourite features",
];

const CATEGORY_SLOT: Record<string, string> = {
  "armour.helmet": "Helmet",
  "armour.chest": "Body Armour",
  "armour.gloves": "Gloves",
  "armour.boots": "Boots",
  "armour.shield": "Weapon 2",
  "armour.buckler": "Weapon 2",
  "armour.focus": "Weapon 2",
  "armour.quiver": "Weapon 2",
  "accessory.ring": "Ring",
  "accessory.amulet": "Amulet",
  "accessory.belt": "Belt",
  "flask.life": "Flask 1",
  "flask.mana": "Flask 2",
};

/** Item image folder -> trade category, for weapons and armour. */
const IMAGE_CATEGORY: Array<[RegExp, string]> = [
  [/\/traps\//i, "weapon.trap"],
  [/\/daggers\//i, "weapon.dagger"],
  [/\/wands\//i, "weapon.wand"],
  [/\/crossbows\//i, "weapon.crossbow"],
  [/\/bows\//i, "weapon.bow"],
  [/\/(quarterstaves|warstaves)\//i, "weapon.warstaff"],
  [/\/staves\//i, "weapon.staff"],
  [/\/spears\//i, "weapon.spear"],
  [/\/sceptres\//i, "weapon.sceptre"],
  [/\/claws\//i, "weapon.claw"],
  [/\/flails\//i, "weapon.flail"],
  [/\/onehandswords\//i, "weapon.onesword"],
  [/\/onehandaxes\//i, "weapon.oneaxe"],
  [/\/onehandmaces\//i, "weapon.onemace"],
  [/\/twohandswords\//i, "weapon.twosword"],
  [/\/twohandaxes\//i, "weapon.twoaxe"],
  [/\/twohandmaces\//i, "weapon.twomace"],
  [/\/helmets\//i, "armour.helmet"],
  [/\/bodyarmours\//i, "armour.chest"],
  [/\/gloves\//i, "armour.gloves"],
  [/\/boots\//i, "armour.boots"],
  [/\/bucklers\//i, "armour.buckler"],
  [/\/shields\//i, "armour.shield"],
  [/\/foci\//i, "armour.focus"],
  [/\/quivers\//i, "armour.quiver"],
];

/** Base name -> trade category, when there is no image to go by. */
const NAME_CATEGORY: Array<[RegExp, string]> = [
  [/ trap$/i, "weapon.trap"],
  [/ (dagger|knife|shank|kris|dirk|stiletto)$/i, "weapon.dagger"],
  [/ (shield)$/i, "armour.shield"],
  [/ (buckler)$/i, "armour.buckler"],
  [/ (focus)$/i, "armour.focus"],
  [/ (quiver)$/i, "armour.quiver"],
  [/ claw$/i, "weapon.claw"],
  [/ flail$/i, "weapon.flail"],
  [/ wand$/i, "weapon.wand"],
  [/ crossbow$/i, "weapon.crossbow"],
  [/ bow$/i, "weapon.bow"],
  [/ quarterstaff$/i, "weapon.warstaff"],
  [/ staff$/i, "weapon.staff"],
  [/ spear$/i, "weapon.spear"],
  [/ sceptre$/i, "weapon.sceptre"],
];

/** Trade category of an item base, from its image or its name. */
export function categoryOfBase(
  base: string,
  imagePath = "",
): string | undefined {
  return (
    IMAGE_CATEGORY.find(([re]) => re.test(imagePath))?.[1] ??
    NAME_CATEGORY.find(([re]) => re.test(` ${base}`))?.[1]
  );
}

/**
 * A search for one weapon or armour base ("Clay Trap") becomes a search for
 * its whole category (any trap) with the same stats. Charms and flasks keep
 * their type, since there it changes what the item does.
 */
export function widenSearch(
  search: GuideTradeSearch,
  imagePath = "",
): GuideTradeSearch {
  const query = search.body.query as {
    type?: string;
    filters?: Record<string, unknown>;
  };
  const type = query.type;
  if (!type) return search;
  const category =
    IMAGE_CATEGORY.find(([re]) => re.test(imagePath))?.[1] ??
    NAME_CATEGORY.find(([re]) => re.test(type))?.[1];
  if (!category) return search;

  const widened = JSON.parse(JSON.stringify(search.body)) as {
    query: {
      type?: string;
      filters?: {
        type_filters?: { filters?: Record<string, unknown> };
      } & Record<string, unknown>;
    };
    sort?: Record<string, unknown>;
  };
  delete widened.query.type;
  const filters = (widened.query.filters ??= {});
  const typeFilters = (filters.type_filters ??= {});
  typeFilters.filters = {
    ...(typeFilters.filters ?? {}),
    category: { option: category },
  };
  return { ...search, body: widened, base: type, label: category };
}

/** Slot of a trade search, from its item category or the image before it. */
export function slotOfSearch(
  body: GuideTradeSearch["body"],
  imagePath: string,
): { slot: string; label: string } | null {
  const query = body.query as {
    type?: string;
    filters?: {
      type_filters?: { filters?: { category?: { option?: string } } };
    };
  };
  const category = query.filters?.type_filters?.filters?.category?.option;
  if (category) {
    if (CATEGORY_SLOT[category]) {
      return { slot: CATEGORY_SLOT[category], label: category };
    }
    if (category.startsWith("weapon")) {
      return { slot: "Weapon 1", label: category };
    }
  }
  const type = query.type ?? "";
  const image = imagePath.toLowerCase();
  if (/charm/i.test(type) || image.includes("/charms/")) {
    return { slot: "Charm", label: type || "charm" };
  }
  if (image.includes("/flasks/")) {
    return {
      slot: image.includes("mana") ? "Flask 2" : "Flask 1",
      label: type || "flask",
    };
  }
  if (image.includes("/weapons/") || /trap|wand|staff|bow/i.test(type)) {
    return { slot: "Weapon 1", label: type || "weapon" };
  }
  if (image.includes("/rings/")) return { slot: "Ring", label: type || "ring" };
  if (image.includes("/amulets/")) {
    return { slot: "Amulet", label: type || "amulet" };
  }
  if (image.includes("/belts/")) return { slot: "Belt", label: type || "belt" };
  return null;
}

function parseTradeUrl(url: string): GuideTradeSearch["body"] | null {
  try {
    const q = new URL(url).searchParams.get("q");
    if (!q) return null;
    const parsed = JSON.parse(q) as GuideTradeSearch["body"];
    return parsed && typeof parsed.query === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/** Plain text of a Markdown line: no images, links reduced to their text. */
function plainLine(line: string) {
  return line
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isJunk(line: string) {
  const lower = line.toLowerCase();
  if (JUNK_LINES.has(lower)) return true;
  if (JUNK_PREFIXES.some((p) => lower.startsWith(p))) return true;
  // counters and lone numbers: "4.2 K", "103", "+6"
  if (/^[+\-•\d.,\sk]*$/i.test(line)) return true;
  return false;
}

export function parseGuideNotes(markdown: string): GuideNotes {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  const trade: GuideTradeSearch[] = [];
  const seenSearches = new Set<string>();
  let skipping = false;
  let lastImage = "";
  let seenVariantList = false;

  for (const raw of lines) {
    const heading = /^(#{1,6})\s+(.*)$/.exec(raw.trim());
    if (heading) {
      const title = plainLine(heading[2]);
      skipping = DROP_SECTIONS.some((re) => re.test(title));
      if (/^build variants/i.test(title)) seenVariantList = true;
      if (!skipping) out.push("", `${heading[1]} ${title}`);
      continue;
    }
    if (skipping) continue;

    for (const m of raw.matchAll(/!\[[^\]]*\]\(([^)]*)\)/g)) lastImage = m[1];
    for (const m of raw.matchAll(
      /https:\/\/www\.pathofexile\.com\/trade2\/search\/[^\s)]+/g,
    )) {
      const body = parseTradeUrl(m[0]);
      if (!body) continue;
      const key = JSON.stringify(body);
      if (seenSearches.has(key)) continue;
      const slot = slotOfSearch(body, lastImage);
      if (!slot) continue;
      seenSearches.add(key);
      trade.push(widenSearch({ ...slot, body }, lastImage));
    }

    const line = plainLine(raw);
    if (!line || isJunk(line)) continue;
    // the variant names repeat above every section of the page
    if (seenVariantList && /^lvl \d+/i.test(line) && out.includes(line)) {
      continue;
    }
    if (out[out.length - 1] === line) continue;
    out.push(line);
  }

  const text = out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_TEXT);
  return { text, trade };
}
