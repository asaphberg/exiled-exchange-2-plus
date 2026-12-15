import { computed, shallowRef } from "vue";
import { createGlobalState } from "@vueuse/core";
import { AppConfig, saveConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { resolvePobInput } from "./pob-code";
import {
  activeStage,
  listStages,
  parsePobBuild,
  PobBuild,
  PobStage,
  stageForLevel,
} from "./pob-build";
import {
  GuideLookups,
  PlannerBuild,
  plannerToPobBuild,
  readPlannerFile,
} from "./planner";
import { compareBuilds } from "./compare";
import { ApiCharacter, apiCharacterToPobBuild } from "./api-character";

export interface PobFileEntry {
  path: string;
  name: string;
  mtime: number;
}

export interface BuildAdvisorConfig {
  /**
   * "api": the character PoB downloaded from the official API (complete);
   * "file": a build PoB saved; "code": a pasted PoB code or link
   */
  characterSource?: "api" | "file" | "code";
  /** where the character comes from */
  characterFile?: string;
  characterInput?: string;
  /** guide PoB code or link */
  guideInput?: string;
  /** guide from a build planner file (Mobalytics "Download Build File") */
  guidePlanner?: string;
  guidePlannerName?: string;
  guideKind?: "pob" | "planner";
  /** stage key, or "auto" to follow the character level */
  guideStage?: string;
  /** custom PoB2 builds folder */
  pobDir?: string;
}

function config(): BuildAdvisorConfig {
  const cfg = AppConfig();
  if (!cfg.buildAdvisor) cfg.buildAdvisor = {};
  return cfg.buildAdvisor;
}

function errorText(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

export const useBuildAdvisor = createGlobalState(() => {
  // create the config block once, not inside computed getters
  config();
  const files = shallowRef<PobFileEntry[]>([]);
  const pobDir = shallowRef("");
  const pobFound = shallowRef(true);

  const character = shallowRef<PobBuild | null>(null);
  const characterName = shallowRef("");
  /** the raw character from the official API, when that is the source */
  const apiCharacter = shallowRef<ApiCharacter | null>(null);
  const apiFound = shallowRef(true);
  const characterError = shallowRef<string | null>(null);
  const characterLoadedAt = shallowRef<number | null>(null);
  const guide = shallowRef<PobBuild | null>(null);
  const guideError = shallowRef<string | null>(null);
  const loading = shallowRef(false);

  let lookups: GuideLookups | undefined;
  /** gem names and passive ids from the installed Path of Building 2 */
  async function loadLookups(): Promise<GuideLookups> {
    if (lookups) return lookups;
    const [gemNames, tree] = await Promise.all([
      fetch("/pob/gem-names")
        .then((r) => r.json() as Promise<Record<string, string>>)
        .catch(() => ({})),
      fetch("/pob/tree-ids")
        .then((r) => r.json() as Promise<{ ids: Record<string, number> }>)
        .catch(() => ({ ids: {} })),
    ]);
    lookups = { gemNames, treeIds: tree.ids };
    return lookups;
  }

  async function useGuideVariants(variants: PlannerBuild[], name: string) {
    guide.value = plannerToPobBuild(variants, await loadLookups());
    config().guidePlanner = JSON.stringify(variants);
    config().guidePlannerName = name;
    config().guideKind = "planner";
  }

  /** A .build file or the ZIP Mobalytics gives ("Download Build File"). */
  async function loadGuideFile(file: File) {
    loading.value = true;
    guideError.value = null;
    try {
      const variants = await readPlannerFile(
        file.name,
        new Uint8Array(await file.arrayBuffer()),
      );
      await useGuideVariants(variants, file.name);
      config().guideStage = "auto";
      saveConfig();
    } catch (e) {
      guideError.value = errorText(e);
    } finally {
      loading.value = false;
    }
  }

  function dirQuery() {
    const dir = config().pobDir;
    return dir ? `dir=${encodeURIComponent(dir)}` : "";
  }

  async function loadFileList() {
    try {
      const response = await fetch(`/pob/list?${dirQuery()}`);
      const body = (await response.json()) as {
        dir: string;
        exists: boolean;
        files: PobFileEntry[];
      };
      files.value = body.files;
      pobDir.value = body.dir;
      pobFound.value = body.exists;
    } catch {
      pobFound.value = false;
    }
  }

  /** Uses an official API character; stats come from a PoB build file. */
  async function applyApiCharacter(body: {
    mtime: number;
    character: ApiCharacter;
  }) {
    const build = apiCharacterToPobBuild(body.character);
    // calculated stats only exist in PoB's build files
    const statsFile = config().characterFile ?? files.value[0]?.path;
    if (statsFile) {
      try {
        const xml = await fetch(
          `/pob/file?path=${encodeURIComponent(statsFile)}&${dirQuery()}`,
        );
        if (xml.ok) {
          const pob = parsePobBuild(await xml.text());
          if (pob.level === build.level) {
            build.stats = pob.stats;
            build.ascendClassName = pob.ascendClassName;
            build.className = pob.className || build.className;
          }
        }
      } catch {}
    }
    character.value = build;
    characterName.value = build.characterName;
    characterLoadedAt.value = body.mtime;
    apiCharacter.value = body.character;
  }

  /** Character from PoB's copy of the API response, stats from a PoB build. */
  async function loadApiCharacter() {
    loading.value = true;
    characterError.value = null;
    try {
      const response = await fetch("/pob/api-character");
      if (!response.ok) {
        // PoB writes every API answer to that file, the character list too:
        // keep showing the last character until another one is imported
        if (!apiCharacter.value) apiFound.value = false;
        return;
      }
      apiFound.value = true;
      await applyApiCharacter(
        (await response.json()) as { mtime: number; character: ApiCharacter },
      );
    } catch (e) {
      characterError.value = errorText(e);
    } finally {
      loading.value = false;
    }
  }

  const pobInstalled = shallowRef(true);
  async function loadPobStatus() {
    try {
      const response = await fetch("/pob/status");
      pobInstalled.value = Boolean(
        ((await response.json()) as { installed?: boolean }).installed,
      );
    } catch {}
  }

  const postAction = async (path: string) =>
    (await (
      await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      })
    ).json()) as Record<string, unknown>;

  /** Starts Path of Building; its Import then updates this tab by itself. */
  async function openPob() {
    characterError.value = null;
    try {
      const res = await postAction("/pob/open");
      if (!res.ok) characterError.value = String(res.error ?? "failed");
    } catch (e) {
      characterError.value = errorText(e);
    }
  }

  /** File dialog that starts in PoB's folder, for the API response file. */
  async function pickApiFile() {
    characterError.value = null;
    try {
      const res = await postAction("/pob/pick-api-file");
      if (res.canceled) return;
      if (!res.character) {
        characterError.value = String(res.error ?? "no-character");
        return;
      }
      setCharacterSource("api");
      apiFound.value = true;
      await applyApiCharacter(
        res as unknown as { mtime: number; character: ApiCharacter },
      );
    } catch (e) {
      characterError.value = errorText(e);
    }
  }

  function setCharacterSource(source: "api" | "file" | "code") {
    config().characterSource = source;
    saveConfig();
  }

  async function loadCharacterFile(path: string) {
    loading.value = true;
    characterError.value = null;
    try {
      const response = await fetch(
        `/pob/file?path=${encodeURIComponent(path)}&${dirQuery()}`,
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      character.value = parsePobBuild(await response.text());
      apiCharacter.value = null;
      characterName.value = "";
      characterLoadedAt.value = Date.now();
      config().characterFile = path;
      config().characterInput = undefined;
      config().characterSource = "file";
      saveConfig();
    } catch (e) {
      characterError.value = errorText(e);
    } finally {
      loading.value = false;
    }
  }

  async function loadCharacterInput(input: string) {
    loading.value = true;
    characterError.value = null;
    try {
      character.value = parsePobBuild(await resolvePobInput(input));
      apiCharacter.value = null;
      characterName.value = "";
      characterLoadedAt.value = Date.now();
      config().characterInput = input.trim();
      config().characterFile = undefined;
      config().characterSource = "code";
      saveConfig();
    } catch (e) {
      characterError.value = errorText(e);
    } finally {
      loading.value = false;
    }
  }

  async function loadGuide(input: string) {
    loading.value = true;
    guideError.value = null;
    try {
      const build = parsePobBuild(await resolvePobInput(input));
      guide.value = build;
      config().guideInput = input.trim();
      config().guideKind = "pob";
      const stages = listStages(build);
      if (!stages.some((s) => s.key === config().guideStage)) {
        // default: the last (most complete) stage of the guide
        config().guideStage = stages[stages.length - 1]?.key;
      }
      saveConfig();
    } catch (e) {
      guideError.value = errorText(e);
    } finally {
      loading.value = false;
    }
  }

  /** Re-reads everything saved in the config (PoB may have saved again). */
  async function refresh() {
    void loadPobStatus();
    await loadFileList();
    const cfg = config();
    const source = cfg.characterSource ?? "api";
    if (source === "api") await loadApiCharacter();
    else if (cfg.characterFile) await loadCharacterFile(cfg.characterFile);
    else if (cfg.characterInput) await loadCharacterInput(cfg.characterInput);
    if (!guide.value) {
      if (cfg.guideKind === "planner" && cfg.guidePlanner) {
        try {
          await useGuideVariants(
            JSON.parse(cfg.guidePlanner) as PlannerBuild[],
            cfg.guidePlannerName ?? "",
          );
        } catch (e) {
          guideError.value = errorText(e);
        }
      } else if (cfg.guideInput) {
        await loadGuide(cfg.guideInput);
      }
    }
  }

  const samePath = (a: string, b: string) =>
    a.replace(/\\/g, "/").toLowerCase() === b.replace(/\\/g, "/").toLowerCase();

  // PoB saved a build: refresh the list and the character, no click needed
  Host.onEvent("MAIN->CLIENT::pob-builds-changed", ({ file }) => {
    void (async () => {
      await loadFileList();
      if ((config().characterSource ?? "api") === "api") {
        await loadApiCharacter();
        return;
      }
      const selected = config().characterFile;
      const stillThere =
        selected && files.value.some((f) => samePath(f.path, selected));
      if (selected && stillThere) {
        if (!file || samePath(file, selected)) await loadCharacterFile(selected);
      } else if (
        files.value.length &&
        (selected || !config().characterInput)
      ) {
        // first build saved in PoB, or the chosen one was renamed/removed
        await loadCharacterFile(files.value[0].path);
      }
    })();
  });

  const guideStages = computed(() => (guide.value ? listStages(guide.value) : []));
  const guideStage = computed<string | undefined>({
    get: () => config().guideStage,
    set: (key) => {
      config().guideStage = key;
      saveConfig();
    },
  });

  /** stage picked by the character level (for guides with "lvl x-y" stages) */
  const autoStage = computed(() =>
    character.value
      ? stageForLevel(guideStages.value, character.value.level)
      : undefined,
  );

  const effectiveStage = computed<PobStage | undefined>(() => {
    if (!guide.value) return undefined;
    if (guideStage.value === "auto") {
      return autoStage.value ?? guideStages.value[guideStages.value.length - 1];
    }
    return (
      guideStages.value.find((s) => s.key === guideStage.value) ??
      activeStage(guide.value)
    );
  });

  const comparison = computed(() => {
    if (!character.value || !guide.value) return null;
    const stage: PobStage = effectiveStage.value ?? activeStage(guide.value);
    return compareBuilds(
      character.value,
      activeStage(character.value),
      guide.value,
      stage,
      // a PoB build is a real character, not a plan with target stats
      { lenientItems: (config().guideKind ?? "pob") === "pob" },
    );
  });

  return {
    files,
    pobDir,
    pobFound,
    character,
    characterName,
    apiCharacter,
    apiFound,
    characterSource: computed(() => config().characterSource ?? "api"),
    setCharacterSource,
    loadApiCharacter,
    pobInstalled,
    openPob,
    pickApiFile,
    characterError,
    characterLoadedAt,
    guide,
    guideError,
    guideStages,
    guideStage,
    autoStage,
    effectiveStage,
    guideKind: computed(() => config().guideKind ?? "pob"),
    guidePlannerName: computed(() => config().guidePlannerName ?? ""),
    loadGuideFile,
    loading,
    comparison,
    selectedFile: computed(() => config().characterFile),
    savedGuideInput: computed(() => config().guideInput ?? ""),
    savedCharacterInput: computed(() => config().characterInput ?? ""),
    loadFileList,
    loadCharacterFile,
    loadCharacterInput,
    loadGuide,
    refresh,
  };
});
