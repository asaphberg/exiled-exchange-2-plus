import { computed, reactive, shallowRef } from "vue";
import { createGlobalState } from "@vueuse/core";
import { AppConfig, saveConfig } from "@/web/Config";
import { useLeagues } from "@/web/background/Leagues";
import { useBuildAdvisor } from "@/web/build/advisor";
import {
  requestResults,
  requestTradeResultList,
  type PricingResult,
} from "@/web/price-check/trade/pathofexile-trade";
import type {
  SearchResult,
  TradeRequest,
} from "@/web/price-check/trade/pathofexile-trade";
import {
  parseGuideNotes,
  widenSearch,
  type GuideTradeSearch,
} from "./guide-notes";
import { buildAnalysisContext } from "./context";
import {
  STATS_ITERATOR,
  STAT_BY_MATCH_STR_V2,
  TRADE_STAT_BY_MATCH_STR,
  type Stat,
} from "@/assets/data";
import { useTradeData } from "@/web/background/TradeData";
import {
  buildUpgradeSearch,
  slotCategory,
  type AiUpgrade,
  type StatResolver,
  type UpgradeTarget,
} from "./upgrade-search";
import {
  fixSearchStats,
  onlyStat,
  statFilters,
  withoutStat,
  type SearchFix,
  type StatData,
  type StatEntry,
} from "./trade-fix";

export type AiProvider = "anthropic" | "openai" | "google";
/** providers whose model list comes from the account */
export type ListedProvider = "openai" | "google";

export interface AiAction {
  priority: "high" | "medium" | "low";
  category: string;
  title: string;
  reason: string;
  how: string;
  cost: "free" | "cheap" | "moderate" | "expensive";
  slot: string;
}

export interface AiResult {
  summary: string;
  correct_choices: string[];
  actions: AiAction[];
  /** equipment to buy, with the stats the new item needs */
  upgrades: AiUpgrade[];
  meta: {
    provider: AiProvider;
    model: string;
    inputTokens: number;
    outputTokens: number;
    ms: number;
    at: number;
    character: string;
    level: number;
    guide: string;
  };
}

export interface AiAnalysisConfig {
  provider?: AiProvider;
  claudeModel?: string;
  openaiModel?: string;
  googleModel?: string;
  language?: "pt" | "en";
  notes?: string;
  notesName?: string;
  notesTrade?: GuideTradeSearch[];
  /** guide page the notes were generated from, and the .md kept for it */
  notesUrl?: string;
  notesFile?: string;
  lastResult?: AiResult;
}

interface AiStatus {
  keys: Record<AiProvider, boolean>;
  encryption: boolean;
  claudeModels: string[];
  defaultClaudeModel: string;
}

export interface TradeTier {
  key: "guide" | "better" | "top";
  /** search id on the trade site, to open it in the browser */
  searchId?: string;
  /** the search that was run, to build links to single listings */
  body?: GuideTradeSearch["body"];
  results: PricingResult[];
  total: number;
  error?: string;
}

function config(): AiAnalysisConfig {
  const cfg = AppConfig();
  if (!cfg.aiAnalysis) cfg.aiAnalysis = {};
  return cfg.aiAnalysis;
}

async function postJson<T>(path: string, body: unknown) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    message?: string;
  };
  if (!response.ok || data.error) {
    throw Object.assign(new Error(data.message || data.error || "failed"), {
      code: data.error ?? "failed",
    });
  }
  return data;
}

const PRIORITIES = new Set(["high", "medium", "low"]);
const COSTS = new Set(["free", "cheap", "moderate", "expensive"]);

/** Keeps only well-formed parts of the model's answer. */
export function readResult(raw: unknown): Omit<AiResult, "meta"> {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const actions = (Array.isArray(obj.actions) ? obj.actions : [])
    .map((a) => (a ?? {}) as Record<string, unknown>)
    .filter((a) => text(a.title))
    .map<AiAction>((a) => ({
      priority: PRIORITIES.has(text(a.priority))
        ? (a.priority as AiAction["priority"])
        : "medium",
      category: text(a.category) || "other",
      title: text(a.title),
      reason: text(a.reason),
      how: text(a.how),
      cost: COSTS.has(text(a.cost)) ? (a.cost as AiAction["cost"]) : "cheap",
      slot: text(a.slot),
    }));
  const upgrades = (Array.isArray(obj.upgrades) ? obj.upgrades : [])
    .map((u) => (u ?? {}) as Record<string, unknown>)
    .filter((u) => text(u.slot))
    .map<AiUpgrade>((u) => ({
      slot: text(u.slot),
      goal: text(u.goal),
      priority: PRIORITIES.has(text(u.priority))
        ? (u.priority as AiUpgrade["priority"])
        : "medium",
      stats: (Array.isArray(u.stats) ? u.stats : [])
        .map((st) => (st ?? {}) as Record<string, unknown>)
        .filter((st) => text(st.text))
        .map((st) => ({
          text: text(st.text),
          min: typeof st.min === "number" && st.min > 0 ? st.min : 0,
        })),
    }))
    .filter((u) => u.stats.length);
  return {
    summary: text(obj.summary),
    correct_choices: (Array.isArray(obj.correct_choices)
      ? obj.correct_choices
      : []
    ).filter((c): c is string => typeof c === "string" && c.length > 0),
    actions,
    upgrades,
  };
}

/** Same search with every stat minimum raised by `factor`. */
export function scaleSearch(
  body: GuideTradeSearch["body"],
  factor: number,
): { body: GuideTradeSearch["body"]; changed: boolean } {
  const copy = JSON.parse(JSON.stringify(body)) as GuideTradeSearch["body"] & {
    query: {
      stats?: Array<{ filters?: Array<{ value?: { min?: number } }> }>;
    };
  };
  let changed = false;
  for (const group of copy.query.stats ?? []) {
    for (const filter of group.filters ?? []) {
      const min = filter.value?.min;
      if (typeof min === "number" && factor !== 1) {
        filter.value!.min = Math.ceil(min * factor);
        changed = true;
      }
    }
  }
  copy.sort = { price: "asc" };
  return { body: copy, changed };
}

/** The guide's search for one of the character's slots ("Ring 2" -> "Ring"). */
export function searchForSlot(trade: GuideTradeSearch[], slot: string) {
  if (!slot) return undefined;
  return (
    trade.find((t) => t.slot === slot) ??
    trade.find((t) => slot.startsWith(`${t.slot} `))
  );
}

/** Suffixes of special-purpose or pricier variants, listed after the rest. */
const OPENAI_VARIANT = /-(pro|mini|nano|chat|healthcare|latest|preview)\b/;
/** GPT-6 tiers, from the most capable (and expensive) to the cheapest. */
const OPENAI_TIERS = ["astra", "sol", "terra", "luna"];

/**
 * OpenAI's chat models for this analysis: voice models removed, then the
 * newest main models first (each version's tiers from Astra to Luna), then
 * variants (-mini, -pro, -healthcare, ...), the "o" series, and dated
 * snapshots ("gpt-5-2025-08-07") last.
 */
export function sortOpenAiModels(ids: string[]) {
  const info = (id: string) => {
    const gpt = /^gpt-(\d+(?:\.\d+)?)(?:-([a-z]+))?/.exec(id);
    const tier = OPENAI_TIERS.indexOf(gpt?.[2] ?? "");
    return {
      dated: Number(/-\d{4}(-\d{2}-\d{2})?$/.test(id)),
      family: gpt ? 0 : /^o\d/.test(id) ? 1 : 2,
      variant: Number(OPENAI_VARIANT.test(id)),
      version: gpt ? parseFloat(gpt[1]) : 0,
      tier: tier === -1 ? OPENAI_TIERS.length : tier,
    };
  };
  return ids
    .filter((id) => !/(^|-)live(-|$)/.test(id))
    .sort((a, b) => {
      const x = info(a);
      const y = info(b);
      return (
        x.dated - y.dated ||
        x.family - y.family ||
        x.variant - y.variant ||
        y.version - x.version ||
        x.tier - y.tier ||
        b.localeCompare(a, undefined, { numeric: true })
      );
    });
}

/** Good value for this task: the newest Sol tier, else the first model. */
export function recommendedOpenAiModel(sorted: string[]) {
  return sorted.find((id) => /^gpt-[\d.]+-sol$/.test(id)) ?? sorted[0];
}

/** The app's stat data, to check guide searches against. */
const APP_STAT_DATA: StatData = {
  byTradeId(tradeId) {
    for (const entry of STATS_ITERATOR(`"${tradeId}"`)) {
      return entry as unknown as StatEntry;
    }
    return undefined;
  },
  byRef(ref) {
    for (const line of STATS_ITERATOR(`"ref": ${JSON.stringify(ref)}`)) {
      const entry = line as unknown as StatEntry;
      const stat = entry.stats
        ? entry.stats.find((s) => s.ref === ref)
        : entry.ref === ref
          ? entry
          : undefined;
      if (stat) return stat;
    }
    return undefined;
  },
};

function statRef(tradeId: string) {
  const entry = APP_STAT_DATA.byTradeId(tradeId);
  const stat = entry?.stats
    ? entry.stats.find((s) =>
        Object.values(s.trade?.ids ?? {}).some((ids) => ids.includes(tradeId)),
      )
    : entry;
  return stat?.ref ?? tradeId;
}

/** Gemini tiers, from the most capable to the cheapest. */
const GEMINI_TIERS = [
  "carbon",
  "pro",
  "neon",
  "hydrogen",
  "flash",
  "flash-lite",
];

/**
 * Gemini's text models, best default first: numbered stable models before
 * previews, aliases ("gemini-flash-latest") and dated snapshots; newest
 * version first, each version from its strongest tier to the cheapest.
 */
export function sortGeminiModels(ids: string[]) {
  const info = (id: string) => {
    const m = /^gemini-(\d+(?:\.\d+)?)-(.+)$/.exec(id);
    const rest = m?.[2] ?? "";
    const base = rest.replace(/-(preview|exp).*$/, "").replace(/-\d+$/, "");
    const tier = GEMINI_TIERS.indexOf(base);
    return {
      alias: m ? 0 : 1,
      dated: Number(/-\d{2}-\d{2}$|-\d{3}$/.test(id)),
      preview: Number(/(preview|exp)/.test(rest)),
      version: m ? parseFloat(m[1]) : 0,
      tier: tier === -1 ? GEMINI_TIERS.length : tier,
    };
  };
  return [...ids].sort((a, b) => {
    const x = info(a);
    const y = info(b);
    return (
      x.alias - y.alias ||
      x.dated - y.dated ||
      x.preview - y.preview ||
      y.version - x.version ||
      x.tier - y.tier ||
      a.localeCompare(b)
    );
  });
}

/** Good value for this task: the newest Neon tier, else Hydrogen, else the first. */
export function recommendedGeminiModel(sorted: string[]) {
  return (
    sorted.find((id) => /^gemini-[\d.]+-neon$/.test(id)) ??
    sorted.find((id) => /^gemini-[\d.]+-hydrogen$/.test(id)) ??
    sorted[0]
  );
}

/**
 * Trade id of a stat text ("# to maximum Life"): the app's stat data first,
 * then the trade site's own list, which also has the newest mods.
 */
export const STAT_RESOLVER: StatResolver = {
  resolve(matchStr, isWeapon) {
    const entry = STAT_BY_MATCH_STR_V2(matchStr);
    if (entry) {
      const stats: Array<Stat & { id?: string }> =
        "stats" in entry ? entry.stats : [entry];
      const matching = stats.filter((st) =>
        st.matchers.some((m) => m.string === matchStr && !m.negate),
      );
      // same text on weapons (local) and elsewhere (global)
      const pick =
        matching.find((st) =>
          isWeapon ? st.id?.startsWith("local_") : !st.id?.startsWith("local_"),
        ) ?? matching[0];
      const id = pick?.trade.ids.explicit?.[0] ?? pick?.trade.ids.implicit?.[0];
      if (id) return id;
    }
    for (const text of [matchStr, `+${matchStr}`, `${matchStr} (Local)`]) {
      const id = TRADE_STAT_BY_MATCH_STR(text)?.explicit?.[0];
      if (id) return id;
    }
    return undefined;
  },
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The same search narrowed to one listing's seller and price, so the trade
 * site shows that item (the site has no link to a single listing).
 */
export function listingSearch(
  body: GuideTradeSearch["body"],
  listing: {
    accountName: string;
    priceAmount: number;
    priceCurrencyTag: string;
  },
): GuideTradeSearch["body"] {
  const copy = JSON.parse(JSON.stringify(body)) as GuideTradeSearch["body"] & {
    query: {
      filters?: {
        trade_filters?: { filters?: Record<string, unknown> };
      } & Record<string, unknown>;
    };
  };
  const filters = (copy.query.filters ??= {});
  const trade = (filters.trade_filters ??= {});
  trade.filters = {
    ...(trade.filters ?? {}),
    account: { input: listing.accountName },
    ...(listing.priceAmount > 0 && listing.priceCurrencyTag
      ? {
          price: {
            option: listing.priceCurrencyTag,
            min: listing.priceAmount,
            max: listing.priceAmount,
          },
        }
      : {}),
  };
  return copy;
}

/** Trade searches wait for the rate limit instead of failing. */
async function searchWithRetry(body: TradeRequest, league: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await requestTradeResultList(body, league);
    } catch (e) {
      const wait = /Retry after (\d+) seconds/.exec(String(e))?.[1];
      if (!wait || attempt >= 4) throw e;
      await sleep(Number(wait) * 1000 + 300);
    }
  }
}

export const useAiAnalysis = createGlobalState(() => {
  config();
  const advisor = useBuildAdvisor();
  const leagues = useLeagues();

  const status = shallowRef<AiStatus | null>(null);
  const listedModels = reactive<Record<ListedProvider, string[]>>({
    openai: [],
    google: [],
  });
  const modelsLoading = reactive<Record<ListedProvider, boolean>>({
    openai: false,
    google: false,
  });
  const busy = shallowRef(false);
  const error = shallowRef<{ code: string; message: string } | null>(null);
  const startedAt = shallowRef(0);
  // analyses saved before upgrades existed have none
  const saved = config().lastResult;
  const result = shallowRef<AiResult | null>(
    saved ? { ...saved, upgrades: saved.upgrades ?? [] } : null,
  );
  const trade = reactive<
    Record<
      string,
      {
        loading: boolean;
        tiers: TradeTier[];
        error?: string;
        /** base the guide named, when the search covers the whole category */
        widenedFrom?: string;
        category?: string;
        /** stats of the guide's search that were corrected or left out */
        fixes?: SearchFix[];
        /** upgrades: what each stat of the suggestion became in the search */
        targets?: UpgradeTarget[];
        /** upgrades: why there is no search */
        problem?: "no-category" | "no-stats";
      }
    >
  >({});

  async function loadStatus() {
    try {
      const response = await fetch("/ai/status");
      status.value = (await response.json()) as AiStatus;
    } catch {
      status.value = null;
    }
  }

  /** Models of the account, for the providers that list them. */
  async function loadModels(which: ListedProvider = "openai") {
    if (!status.value?.keys[which] || modelsLoading[which]) return;
    modelsLoading[which] = true;
    try {
      const data = await postJson<{ models: string[] }>("/ai/models", {
        provider: which,
      });
      const sorted =
        which === "openai"
          ? sortOpenAiModels(data.models)
          : sortGeminiModels(data.models);
      listedModels[which] = sorted;
      const field = which === "openai" ? "openaiModel" : "googleModel";
      const current = config()[field];
      if ((!current || !sorted.includes(current)) && sorted.length) {
        config()[field] =
          which === "openai"
            ? recommendedOpenAiModel(sorted)
            : recommendedGeminiModel(sorted);
        saveConfig();
      }
    } catch (e) {
      error.value = {
        code: (e as { code?: string }).code ?? "failed",
        message: String((e as Error).message),
      };
    } finally {
      modelsLoading[which] = false;
    }
  }

  /** The key goes straight to the main process; nothing keeps a copy here. */
  async function saveKey(provider: AiProvider, key: string | null) {
    error.value = null;
    try {
      const data = await postJson<{ keys: AiStatus["keys"] }>("/ai/key", {
        provider,
        key,
      });
      if (status.value) status.value = { ...status.value, keys: data.keys };
      if (provider !== "anthropic" && key) await loadModels(provider);
      return true;
    } catch (e) {
      error.value = {
        code: (e as { code?: string }).code ?? "failed",
        message: String((e as Error).message),
      };
      return false;
    }
  }

  const provider = computed<AiProvider>({
    get: () => config().provider ?? "anthropic",
    set: (value) => {
      config().provider = value;
      saveConfig();
      if (value !== "anthropic" && !listedModels[value].length) {
        void loadModels(value);
      }
    },
  });
  const model = computed<string>({
    get: () =>
      provider.value === "openai"
        ? (config().openaiModel ?? "")
        : provider.value === "google"
          ? (config().googleModel ?? "")
          : (config().claudeModel ??
            status.value?.defaultClaudeModel ??
            "claude-opus-5-5"),
    set: (value) => {
      if (provider.value === "openai") config().openaiModel = value;
      else if (provider.value === "google") config().googleModel = value;
      else config().claudeModel = value;
      saveConfig();
    },
  });
  const language = computed<"pt" | "en">({
    get: () => config().language ?? "pt",
    set: (value) => {
      config().language = value;
      saveConfig();
    },
  });

  async function loadNotesFile(file: File) {
    const parsed = parseGuideNotes(await file.text());
    config().notes = parsed.text;
    config().notesName = file.name;
    config().notesTrade = parsed.trade;
    config().notesUrl = undefined;
    config().notesFile = undefined;
    saveConfig();
  }
  function clearNotes() {
    config().notes = undefined;
    config().notesName = undefined;
    config().notesTrade = undefined;
    config().notesUrl = undefined;
    config().notesFile = undefined;
    saveConfig();
  }

  const pageBusy = shallowRef(false);
  const pageStartedAt = shallowRef(0);
  const pageError = shallowRef<{ code: string; message: string } | null>(null);

  /** Reads the guide page with crawl4ai (in the main process) and uses it. */
  async function loadNotesFromUrl(url: string) {
    if (pageBusy.value || !url.trim()) return;
    pageBusy.value = true;
    pageStartedAt.value = Date.now();
    pageError.value = null;
    try {
      const page = await postJson<{
        markdown: string;
        title: string;
        file: string;
      }>("/ai/guide-page", { url: url.trim() });
      const parsed = parseGuideNotes(page.markdown);
      config().notes = parsed.text;
      config().notesTrade = parsed.trade;
      config().notesName = page.title || url.trim();
      config().notesUrl = url.trim();
      config().notesFile = page.file;
      saveConfig();
    } catch (e) {
      pageError.value = {
        code: (e as { code?: string }).code ?? "crawl-failed",
        message: String((e as Error).message),
      };
    } finally {
      pageBusy.value = false;
    }
  }

  async function showNotesFile() {
    const file = config().notesFile;
    if (file) await postJson("/ai/show-file", { file }).catch(() => {});
  }

  const guideTitle = computed(() => {
    const name = advisor.guidePlannerName.value;
    return advisor.guideKind.value === "planner" && name
      ? name.replace(/\.(zip|build)$/i, "")
      : advisor.guide.value
        ? `${advisor.guide.value.ascendClassName || advisor.guide.value.className} level ${advisor.guide.value.level} (Path of Building)`
        : "Path of Building build";
  });

  const context = computed(() => {
    const character = advisor.character.value;
    const guide = advisor.guide.value;
    const comparison = advisor.comparison.value;
    if (!character || !guide || !comparison) return "";
    return buildAnalysisContext({
      character,
      characterName: advisor.characterName.value,
      apiCharacter: advisor.apiCharacter.value,
      guide,
      guideTitle: guideTitle.value,
      stage: advisor.effectiveStage.value,
      comparison,
      notes: config().notes ?? "",
      tradeLines: tradeLines.value,
    });
  });

  const hasKey = computed(() => Boolean(status.value?.keys[provider.value]));

  async function analyze() {
    if (!context.value || busy.value) return;
    busy.value = true;
    error.value = null;
    startedAt.value = Date.now();
    try {
      const data = await postJson<{
        result: unknown;
        model: string;
        inputTokens: number;
        outputTokens: number;
        ms: number;
      }>("/ai/analyze", {
        provider: provider.value,
        model: model.value,
        language: language.value,
        content: context.value,
      });
      const character = advisor.character.value;
      const next: AiResult = {
        ...readResult(data.result),
        meta: {
          provider: provider.value,
          model: data.model,
          inputTokens: data.inputTokens,
          outputTokens: data.outputTokens,
          ms: data.ms,
          at: Date.now(),
          character: advisor.characterName.value,
          level: character?.level ?? 0,
          guide: guideTitle.value,
        },
      };
      result.value = next;
      config().lastResult = next;
      saveConfig();
      for (const key of Object.keys(trade)) Reflect.deleteProperty(trade, key);
      // look the suggested upgrades up on the trade site right away
      void searchAllUpgrades(next.upgrades);
    } catch (e) {
      error.value = {
        code: (e as { code?: string }).code ?? "failed",
        message: String((e as Error).message),
      };
    } finally {
      busy.value = false;
    }
  }

  /** Three price levels: the guide's minimums, then 1.5x and 2x of them. */
  async function searchTiers(slot: string) {
    const saved = searchForSlot(config().notesTrade ?? [], slot);
    const league = leagues.selectedId.value;
    if (!saved || !league || trade[slot]?.loading) return;
    // also covers searches saved before bases were widened
    const search = widenSearch(saved);
    trade[slot] = {
      loading: true,
      tiers: [],
      widenedFrom: search.base,
      category: search.base ? search.label : undefined,
    };
    await runTiers(slot, search.body, league);
  }

  /** Upgrade suggested by the AI: search built from its stats. */
  async function searchUpgrade(upgrade: AiUpgrade) {
    const key = `upgrade:${upgrade.slot}`;
    const league = leagues.selectedId.value;
    if (!league || trade[key]?.loading) return;
    const current = advisor.comparison.value?.items.find(
      (row) => row.slot === upgrade.slot,
    );
    const category = slotCategory(
      upgrade.slot,
      current?.mine?.base ?? current?.guide?.base,
    );
    if (!category) {
      trade[key] = { loading: false, tiers: [], problem: "no-category" };
      return;
    }
    // the trade site's own stat list knows the newest mods
    const tradeData = useTradeData();
    tradeData.expressInterest();
    await tradeData.load().catch(() => {});
    const built = buildUpgradeSearch(upgrade, category, STAT_RESOLVER);
    trade[key] = {
      loading: true,
      tiers: [],
      targets: built.targets,
      category,
    };
    if (!built.targets.some((t) => t.tradeId)) {
      trade[key].loading = false;
      trade[key].problem = "no-stats";
      return;
    }
    await runTiers(key, built.body, league);
  }

  /** Searches every upgrade one after the other (the trade site limits searches). */
  let upgradeQueue: Promise<void> = Promise.resolve();
  function searchAllUpgrades(upgrades: AiUpgrade[]) {
    for (const upgrade of upgrades) {
      upgradeQueue = upgradeQueue.then(() => searchUpgrade(upgrade));
    }
    return upgradeQueue;
  }

  /** Three price levels of a search: as asked, then 1.5x and 2x the minimums. */
  async function runTiers(
    slot: string,
    searchBody: GuideTradeSearch["body"],
    league: string,
  ) {
    const fixed = fixSearchStats(searchBody, APP_STAT_DATA);
    let body = fixed.body;
    trade[slot].fixes = fixed.fixes;
    const state = trade[slot];
    const run = async (b: GuideTradeSearch["body"]) =>
      await searchWithRetry(b as unknown as TradeRequest, league);

    try {
      let first: SearchResult | undefined;
      try {
        first = await run(scaleSearch(body, 1).body);
        // nothing at all: find which stat cannot exist on this item type
        if (first.total === 0) {
          const removed: string[] = [];
          for (const filter of statFilters(body).slice(0, 6)) {
            if (!filter.id) continue;
            const probe = await run(onlyStat(body, filter.id));
            if (probe.total === 0) removed.push(filter.id);
          }
          for (const id of removed) {
            body = withoutStat(body, id);
            state.fixes!.push({
              kind: "removed",
              from: statRef(id),
              reason: "no-listing",
            });
          }
          if (removed.length) first = await run(scaleSearch(body, 1).body);
        }
      } catch (e) {
        state.tiers.push({
          key: "guide",
          results: [],
          total: 0,
          error: String((e as Error).message ?? e),
        });
        return;
      }

      const plan: Array<[TradeTier["key"], number]> = [
        ["guide", 1],
        ["better", 1.5],
        ["top", 2],
      ];
      for (const [key, factor] of plan) {
        const scaled = scaleSearch(body, factor);
        if (factor !== 1 && !scaled.changed) break;
        try {
          const tierBody =
            factor === 1 ? scaleSearch(body, 1).body : scaled.body;
          const found = factor === 1 ? first : await run(tierBody);
          const ids = found.result.slice(0, 4);
          const results = ids.length
            ? await requestResults(found.id, ids, {
                accountName: AppConfig().accountName,
              })
            : [];
          state.tiers.push({
            key,
            results,
            total: found.total,
            searchId: found.id,
            body: tierBody,
          });
        } catch (e) {
          state.tiers.push({
            key,
            results: [],
            total: 0,
            error: String((e as Error).message ?? e),
          });
        }
      }
    } finally {
      state.loading = false;
    }
  }

  /** What each guide search really looks for, told to the AI. */
  const tradeLines = computed(() =>
    (config().notesTrade ?? []).map((saved) => {
      const search = widenSearch(saved);
      const { fixes } = fixSearchStats(search.body, APP_STAT_DATA);
      const parts = [
        search.base
          ? `${search.slot}: any ${search.label} (the guide's example base is ${search.base})`
          : `${search.slot}: ${search.label}`,
      ];
      for (const fix of fixes) {
        parts.push(
          fix.kind === "swapped"
            ? `the guide asked for "${fix.from}", which cannot roll on this item type; the app searches "${fix.to}" instead`
            : `the guide asked for "${fix.from}", which cannot roll on this item type; the app leaves it out`,
        );
      }
      return parts.join("; ");
    }),
  );

  return {
    status,
    loadStatus,
    saveKey,
    listedModels,
    modelsLoading,
    loadModels,
    provider,
    model,
    language,
    notesName: computed(() => config().notesName ?? ""),
    notesLength: computed(() => config().notes?.length ?? 0),
    notesTrade: computed(() => config().notesTrade ?? []),
    loadNotesFile,
    clearNotes,
    loadNotesFromUrl,
    showNotesFile,
    pageBusy,
    pageStartedAt,
    pageError,
    notesUrl: computed(() => config().notesUrl ?? ""),
    hasNotesFile: computed(() => Boolean(config().notesFile)),
    guideTitle,
    context,
    hasKey,
    busy,
    error,
    startedAt,
    analyze,
    result,
    trade,
    searchTiers,
    searchUpgrade,
    searchAllUpgrades,
    league: leagues.selectedId,
  };
});
