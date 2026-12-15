<template>
  <div
    class="font-exo2 flex h-full flex-col gap-4 overflow-y-auto bg-gray-800 p-4 text-gray-200"
  >
    <!-- ============ sources ============ -->
    <div class="grid grid-cols-2 gap-4">
      <!-- your character -->
      <section class="flex flex-col gap-3 rounded-xl bg-gray-900 p-4">
        <header class="flex items-center gap-3">
          <i class="fas fa-user text-gray-500" />
          <h2 class="text-base font-semibold text-white">
            {{ t(":character") }}
          </h2>
          <div class="flex rounded-md bg-gray-800 p-0.5 text-xs">
            <button
              v-for="option in sourceOptions"
              :key="option.id"
              class="rounded px-2 py-0.5"
              :class="
                characterSource === option.id
                  ? 'bg-gray-600 text-white'
                  : 'text-gray-400 hover:text-gray-200'
              "
              @click="selectSource(option.id)"
            >
              {{ option.label }}
            </button>
          </div>
          <div class="flex-1" />
          <button
            class="rounded-md px-2 py-1 text-gray-400 hover:bg-gray-800 hover:text-white"
            :title="t(':reload')"
            :disabled="loading"
            @click="refresh"
          >
            <i class="fas fa-sync-alt" :class="{ 'fa-spin': loading }" />
          </button>
        </header>

        <template v-if="characterSource === 'api'">
          <div
            v-if="!apiFound"
            class="rounded-lg bg-gray-800 p-3 text-sm text-gray-300"
          >
            <div class="mb-2 font-semibold text-white">
              {{ t(":steps_title") }}
            </div>
            <ol class="list-inside list-decimal space-y-1 text-gray-300">
              <li>{{ t(":step_open") }}</li>
              <li>{{ t(":step_login") }}</li>
              <li>{{ t(":step_import") }}</li>
              <li>{{ t(":step_done") }}</li>
            </ol>
          </div>
          <div v-else-if="character" class="flex items-center gap-3">
            <div
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gray-800 text-lg font-semibold text-yellow-300"
              :title="t(':level')"
            >
              {{ character.level }}
            </div>
            <div class="min-w-0">
              <div class="truncate text-lg font-semibold text-white">
                {{ characterName }}
              </div>
              <div class="text-sm text-gray-400">
                {{ character.ascendClassName || character.className }}
                <span class="text-gray-600">·</span>
                {{ t(":imported_at", [formatDate(characterLoadedAt ?? 0)]) }}
              </div>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button
              class="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm"
              :class="
                apiFound
                  ? 'bg-gray-800 text-gray-200 hover:bg-gray-700'
                  : 'bg-yellow-300 font-semibold text-gray-900 hover:bg-yellow-200'
              "
              :disabled="!pobInstalled"
              @click="openPob"
            >
              <i class="fas fa-external-link-alt" /> {{ t(":open_pob") }}
            </button>
            <button
              class="flex items-center gap-1.5 rounded-md bg-gray-800 px-3 py-1.5 text-sm text-gray-200 hover:bg-gray-700"
              @click="pickApiFile"
            >
              <i class="fas fa-folder-open" /> {{ t(":pick_api_file") }}
            </button>
            <span v-if="apiFound" class="text-xs text-gray-500">{{
              t(":api_hint_short")
            }}</span>
          </div>
          <div v-if="!pobInstalled" class="text-xs text-orange-300">
            <i class="fas fa-exclamation-triangle mr-1" />{{
              t(":pob_not_installed")
            }}
          </div>
        </template>

        <template v-else-if="characterSource === 'file'">
          <select
            v-if="pobFound && files.length"
            class="rounded-md bg-gray-800 px-2 py-1.5"
            :value="selectedFile"
            @change="
              loadCharacterFile(($event.target as HTMLSelectElement).value)
            "
          >
            <option v-if="!selectedFile" value="" disabled>
              {{ t(":pick_build") }}
            </option>
            <option v-for="file in files" :key="file.path" :value="file.path">
              {{ file.name }} — {{ formatDate(file.mtime) }}
            </option>
          </select>
          <div v-else class="rounded-lg bg-gray-800 p-3 text-sm text-gray-400">
            {{ t(":pob_not_found", [pobDir]) }}
          </div>
          <build-line v-if="character" :build="character" />
        </template>

        <template v-else>
          <div class="flex gap-2">
            <textarea
              v-model="characterInput"
              rows="2"
              class="min-w-0 flex-1 resize-none rounded-md bg-gray-800 p-2 font-sans text-xs"
              :placeholder="t(':code_placeholder')"
            />
            <button
              class="self-start rounded-md bg-gray-700 px-3 py-1 text-sm hover:bg-gray-600"
              @click="loadCharacterInput(characterInput)"
            >
              {{ t(":load") }}
            </button>
          </div>
          <build-line v-if="character" :build="character" />
        </template>

        <div v-if="characterError" class="text-sm text-red-400">
          <i class="fas fa-exclamation-triangle mr-1" />
          <template v-if="characterError === 'not-installed'">{{
            t(":pob_not_installed")
          }}</template>
          <template v-else-if="characterError === 'no-character'">{{
            t(":file_no_character")
          }}</template>
          <template v-else
            >{{ t(":load_error") }} ({{ characterError }})</template
          >
        </div>
      </section>

      <!-- build guide -->
      <section
        class="flex flex-col gap-3 rounded-xl bg-gray-900 p-4 transition-shadow"
        :class="{ 'ring-2 ring-yellow-300': dragging }"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
      >
        <header class="flex items-center gap-3">
          <i class="fas fa-book-open text-gray-500" />
          <h2 class="text-base font-semibold text-white">{{ t(":guide") }}</h2>
          <div class="flex-1" />
          <button
            class="rounded-md bg-gray-800 px-3 py-1 text-xs text-gray-200 hover:bg-gray-700"
            @click="fileInput?.click()"
          >
            <i class="fas fa-file-import mr-1" /> {{ t(":open_file_short") }}
          </button>
          <input
            ref="fileInput"
            type="file"
            accept=".zip,.build"
            class="hidden"
            @change="onFilePicked"
          />
        </header>

        <div v-if="guide" class="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div class="min-w-0 flex-1">
            <div class="truncate text-lg font-semibold text-white">
              {{ guideTitle }}
            </div>
            <div class="text-sm text-gray-400">
              {{ guide.ascendClassName || guide.className }}
              <template v-if="guideStages.length > 1">
                <span class="text-gray-600">·</span>
                {{ t(":variants", [guideStages.length]) }}
              </template>
            </div>
          </div>
          <select
            v-if="guideStages.length > 1"
            v-model="guideStage"
            class="max-w-[18rem] rounded-md bg-gray-800 px-2 py-1 text-sm"
          >
            <option v-if="hasLevelStages" value="auto">
              {{ t(":stage_auto", [autoStage?.title ?? "—"]) }}
            </option>
            <option
              v-for="stage in guideStages"
              :key="stage.key"
              :value="stage.key"
            >
              {{ stage.title }}
            </option>
          </select>
        </div>

        <details class="text-sm" :open="!guide">
          <summary class="cursor-pointer text-gray-400">
            {{ t(":guide_paste") }}
          </summary>
          <div class="mt-2 flex gap-2">
            <textarea
              v-model="guideInput"
              rows="2"
              class="min-w-0 flex-1 resize-none rounded-md bg-gray-800 p-2 font-sans text-xs"
              :placeholder="t(':guide_placeholder')"
            />
            <button
              class="self-start rounded-md bg-gray-700 px-3 py-1 hover:bg-gray-600"
              @click="loadGuide(guideInput)"
            >
              {{ t(":load") }}
            </button>
          </div>
          <div class="mt-1 text-xs text-gray-500">{{ t(":guide_hint") }}</div>
        </details>

        <div v-if="guideError" class="text-sm text-red-400">
          <i class="fas fa-exclamation-triangle mr-1" />
          {{ t(":load_error") }} ({{ guideError }})
        </div>
      </section>
    </div>

    <div
      v-if="!comparison"
      class="rounded-xl border border-dashed border-gray-600 p-8 text-center text-gray-400"
    >
      <i class="fas fa-balance-scale mb-2 block text-2xl text-gray-600" />
      {{ t(":need_both") }}
    </div>

    <template v-else>
      <!-- ============ summary ============ -->
      <div class="flex flex-wrap items-stretch gap-3">
        <div
          v-for="tile in summaryTiles"
          :key="tile.key"
          class="flex min-w-[11rem] flex-1 items-center gap-3 rounded-xl bg-gray-900 px-4 py-3"
        >
          <div
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
            :class="
              tile.count
                ? 'bg-red-900/40 text-red-300'
                : 'bg-green-900/40 text-green-300'
            "
          >
            <i :class="tile.count ? tile.icon : 'fas fa-check'" />
          </div>
          <div>
            <div class="text-xl font-semibold tabular-nums text-white">
              {{ tile.count }}
            </div>
            <div class="text-xs text-gray-400">{{ tile.label }}</div>
          </div>
        </div>
        <button
          class="flex items-center gap-2 rounded-xl px-4 text-sm"
          :class="
            onlyIssues
              ? 'bg-yellow-300 font-semibold text-gray-900'
              : 'bg-gray-900 text-gray-300 hover:bg-gray-700'
          "
          @click="onlyIssues = !onlyIssues"
        >
          <i class="fas fa-filter" /> {{ t(":only_issues") }}
        </button>
      </div>

      <!-- ============ stats ============ -->
      <section v-if="hasStats" class="rounded-xl bg-gray-900 p-4">
        <div class="grid gap-4 xl:grid-cols-2">
          <div>
            <h3 class="section-title">{{ t(":stats") }}</h3>
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div
                v-for="tile in statTiles"
                :key="tile.stat"
                class="rounded-lg bg-gray-800 px-3 py-2"
              >
                <div class="text-xs text-gray-500">{{ tile.label }}</div>
                <div class="text-lg font-semibold tabular-nums text-white">
                  {{ tile.value }}
                </div>
                <div
                  v-if="tile.guide"
                  class="text-xs tabular-nums text-gray-500"
                >
                  {{ t(":guide_value", [tile.guide]) }}
                </div>
              </div>
            </div>
          </div>
          <div v-if="resistances.length">
            <h3 class="section-title">
              {{ t(":resistances", "Resistances") }}
            </h3>
            <div class="grid grid-cols-2 gap-2">
              <div
                v-for="res in resistances"
                :key="res.stat"
                class="rounded-lg bg-gray-800 px-3 py-2"
                :title="res.label"
              >
                <div class="flex items-center justify-between">
                  <span class="text-2xl leading-none">{{ res.emoji }}</span>
                  <span
                    class="text-xl font-semibold tabular-nums"
                    :class="res.color"
                    >{{ res.value }}%</span
                  >
                </div>
                <div
                  class="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-700"
                >
                  <div
                    class="h-full rounded-full"
                    :class="res.bar"
                    :style="{ width: `${res.fill}%` }"
                  />
                </div>
                <div class="mt-1.5 text-sm font-medium" :class="res.noteColor">
                  {{ res.note }}
                </div>
              </div>
            </div>
          </div>
        </div>
        <div v-if="dpsUnavailable" class="mt-3 text-xs text-gray-500">
          <i class="fas fa-info-circle mr-1" />{{ t(":dps_unavailable") }}
        </div>
      </section>

      <!-- ============ skills ============ -->
      <section class="rounded-xl bg-gray-900 p-4">
        <h3 class="section-title">
          {{ t(":skills") }}
          <span class="count">{{ visibleSkills.length }}</span>
        </h3>
        <div
          v-if="!visibleSkills.length"
          class="flex items-center gap-2 text-sm text-green-300"
        >
          <i class="fas fa-check-circle" /> {{ t(":all_good") }}
        </div>
        <div
          class="grid gap-3"
          style="grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr))"
        >
          <div
            v-for="skill in visibleSkills"
            :key="skill.name"
            class="flex flex-col gap-2.5 rounded-lg border bg-gray-800 p-3"
            :class="
              skillHasIssue(skill) ? 'border-red-900/70' : 'border-gray-700/60'
            "
          >
            <div class="flex items-center gap-3">
              <img
                v-if="skillIcon(skill)"
                :src="skillIcon(skill)"
                class="h-9 w-9 shrink-0 object-contain"
              />
              <div
                v-else
                class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-700"
              >
                <i class="fas fa-gem text-xs text-gray-500" />
              </div>
              <div class="min-w-0 flex-1">
                <div class="truncate font-semibold text-white">
                  {{ skill.name }}
                </div>
                <div class="text-xs text-gray-500">
                  {{ skillSubtitle(skill) }}
                </div>
              </div>
              <i
                class="text-xl"
                :class="skillIconClass(skill)"
                :title="skillIconTitle(skill)"
              />
            </div>
            <div v-if="skill.supports.length" class="flex flex-wrap gap-1.5">
              <span
                v-for="support in skill.supports"
                :key="support.name + support.status"
                class="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs"
                :class="supportPill(support.status)"
                :title="supportTitle(support)"
              >
                <i class="text-[10px]" :class="supportIcon(support.status)" />
                {{ supportLabel(support) }}
              </span>
            </div>
          </div>
        </div>
        <div
          v-if="comparison.extraSkills.length && !onlyIssues"
          class="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-gray-400"
        >
          <span>{{ t(":extra_skills") }}:</span>
          <span
            v-for="name in comparison.extraSkills"
            :key="name"
            class="rounded-full bg-gray-800 px-2 py-0.5 text-gray-300"
            >{{ name }}</span
          >
        </div>
      </section>

      <!-- ============ equipment ============ -->
      <section class="rounded-xl bg-gray-900 p-4">
        <h3 class="section-title">
          {{ t(":items") }}
          <span class="count">{{ visibleItems.length }}</span>
        </h3>
        <div v-if="!guideHasItems" class="text-sm text-gray-400">
          {{ t(":guide_no_items") }}
        </div>
        <template v-else>
          <div
            v-if="!visibleItems.length"
            class="flex items-center gap-2 text-sm text-green-300"
          >
            <i class="fas fa-check-circle" /> {{ t(":all_good") }}
          </div>
          <div
            class="grid gap-3"
            style="grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr))"
          >
            <div
              v-for="row in visibleItems"
              :key="row.slot"
              class="flex flex-col rounded-lg border bg-gray-800 p-3"
              :class="[
                itemHasIssue(row) ? 'border-red-900/70' : 'border-gray-700/60',
                row.status === 'extra' ? 'opacity-60' : '',
              ]"
            >
              <div class="mb-2 flex items-center gap-2">
                <span
                  class="text-xs font-semibold uppercase tracking-wider text-gray-500"
                  >{{ row.slot }}</span
                >
                <div class="flex-1" />
                <span
                  v-if="row.mine && row.stats.length"
                  class="text-xs tabular-nums text-gray-400"
                  >{{ row.matchedStats }}/{{ row.stats.length }}</span
                >
                <i
                  class="text-lg"
                  :class="itemStatusIcon(row)"
                  :title="itemStatusTitle(row)"
                />
              </div>
              <div class="flex gap-3">
                <div
                  class="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-gray-900"
                >
                  <img
                    v-if="row.mine && itemIcon(row.mine)"
                    :src="itemIcon(row.mine)"
                    class="max-h-full max-w-full object-contain"
                  />
                  <i v-else class="fas fa-ban text-gray-700" />
                </div>
                <div class="min-w-0 flex-1 text-sm">
                  <template v-if="row.mine">
                    <div
                      class="truncate"
                      :class="rarityClass(row.mine.rarity)"
                    >
                      {{ row.mine.name }}
                    </div>
                    <div
                      v-if="row.mine.name !== row.mine.base"
                      class="truncate text-xs text-gray-500"
                    >
                      {{ row.mine.base }}
                    </div>
                  </template>
                  <div v-else class="text-red-300">
                    {{ t(":item_missing") }}
                  </div>
                  <div
                    v-if="row.guide"
                    class="mt-1 truncate text-xs text-gray-500"
                  >
                    {{ t(":guide") }}:
                    <span :class="rarityClass(row.guide.rarity)">{{
                      row.guide.name
                    }}</span>
                    <template v-if="row.status === 'later'">
                      · {{ t(":from_level", [row.guide.minLevel]) }}</template
                    >
                  </div>
                </div>
              </div>
              <ul
                v-if="row.stats.length"
                class="mt-2 space-y-0.5 border-t border-gray-700 pt-2 text-sm"
              >
                <li
                  v-for="(stat, idx) in row.stats"
                  :key="idx"
                  class="flex items-start gap-2"
                >
                  <i
                    class="mt-1 w-3 shrink-0 text-xs"
                    :class="
                      stat.have
                        ? 'fas fa-check text-green-400'
                        : row.mine
                          ? 'fas fa-times text-red-400'
                          : 'fas fa-circle text-[6px] text-gray-500'
                    "
                  />
                  <span
                    :class="stat.have ? 'text-gray-400' : 'text-gray-100'"
                    >{{ stat.text }}</span
                  >
                </li>
              </ul>
            </div>
          </div>
        </template>
      </section>

      <!-- ============ passive tree ============ -->
      <section class="rounded-xl bg-gray-900 p-4">
        <h3 class="section-title">{{ t(":tree") }}</h3>
        <div class="flex flex-wrap items-center gap-3">
          <div class="tree-stat">
            <i
              class="fas"
              :class="
                comparison.tree.missing
                  ? 'fa-times-circle text-red-400'
                  : 'fa-check-circle text-green-400'
              "
            />
            <b class="tabular-nums text-white">{{ comparison.tree.missing }}</b>
            {{ t(":tree_missing") }}
          </div>
          <div class="tree-stat">
            <i class="fas fa-plus-circle text-gray-400" />
            <b class="tabular-nums text-white">{{ comparison.tree.extra }}</b>
            {{ t(":tree_extra") }}
          </div>
          <div class="tree-stat">
            <i class="fas fa-project-diagram text-gray-400" />
            <b class="tabular-nums text-white">{{ comparison.tree.myNodes }}</b>
            {{ t(":tree_yours") }}
            <span class="text-gray-600">·</span>
            <b class="tabular-nums text-white">{{
              comparison.tree.guideNodes
            }}</b>
            {{ t(":tree_guide") }}
          </div>
        </div>
        <div
          v-if="
            comparison.tree.sameClass === false ||
            comparison.tree.sameAscendancy === false
          "
          class="mt-2 text-sm text-red-300"
        >
          <i class="fas fa-exclamation-triangle mr-1" />{{
            t(":tree_other_class")
          }}
        </div>
        <div
          v-if="comparison.tree.guideUnmapped"
          class="mt-2 text-xs text-gray-500"
        >
          <i class="fas fa-info-circle mr-1" />{{
            t(":tree_unmapped", [comparison.tree.guideUnmapped])
          }}
        </div>
      </section>
    </template>
  </div>
</template>

<script lang="ts">
import {
  computed,
  defineComponent,
  h,
  onMounted,
  PropType,
  shallowRef,
} from "vue";
import { useI18nNs } from "@/web/i18n";
import { ITEM_BY_REF } from "@/assets/data";
import { useBuildAdvisor } from "./advisor";
import type { PobBuild, PobItem } from "./pob-build";
import type {
  ItemComparison,
  SkillComparison,
  SupportStatus,
} from "./compare";

type Support = SkillComparison["supports"][number];

const RESIST_CAP = 75;

const MAIN_STATS: Array<{ stat: string; label: string }> = [
  { stat: "Life", label: "stat_life" },
  { stat: "EnergyShield", label: "stat_es" },
  { stat: "TotalEHP", label: "stat_ehp" },
  { stat: "Mana", label: "stat_mana" },
  { stat: "Armour", label: "stat_armour" },
  { stat: "Evasion", label: "stat_evasion" },
  { stat: "Spirit", label: "stat_spirit" },
  { stat: "EffectiveMovementSpeedMod", label: "stat_move" },
  { stat: "Str", label: "stat_str" },
  { stat: "Dex", label: "stat_dex" },
  { stat: "Int", label: "stat_int" },
];
const DPS_STATS = ["FullDPS", "CombinedDPS", "TotalDPS"];
const RESISTS: Array<{ stat: string; label: string; emoji: string }> = [
  { stat: "FireResist", label: "stat_fire", emoji: "🔥" },
  { stat: "ColdResist", label: "stat_cold", emoji: "❄️" },
  { stat: "LightningResist", label: "stat_lightning", emoji: "⚡" },
  { stat: "ChaosResist", label: "stat_chaos", emoji: "☠️" },
];

function formatNumber(value: number) {
  return Math.abs(value) >= 10000
    ? new Intl.NumberFormat(undefined, {
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(value)
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(
        value,
      );
}

function formatStat(stat: string, value: number) {
  // movement speed comes as a multiplier (1.116 = +11.6%)
  if (stat === "EffectiveMovementSpeedMod") {
    const pct = (value - 1) * 100;
    return `${pct >= 0 ? "+" : ""}${formatNumber(pct)}%`;
  }
  return formatNumber(value);
}

/** One line with class and level, for builds without a character name. */
const BuildLine = defineComponent({
  props: { build: { type: Object as PropType<PobBuild>, required: true } },
  setup(props) {
    const { t } = useI18nNs("build");
    return () =>
      h("div", { class: "text-sm text-gray-400" }, [
        h(
          "span",
          { class: "font-semibold text-white" },
          props.build.ascendClassName || props.build.className,
        ),
        props.build.level ? ` · ${t(":level")} ${props.build.level}` : "",
      ]);
  },
});

export default defineComponent({
  components: { BuildLine },
  setup() {
    const { t } = useI18nNs("build");
    const advisor = useBuildAdvisor();
    const characterInput = shallowRef(advisor.savedCharacterInput.value);
    const guideInput = shallowRef(advisor.savedGuideInput.value);
    const dragging = shallowRef(false);
    const onlyIssues = shallowRef(false);
    const fileInput = shallowRef<HTMLInputElement | null>(null);

    onMounted(() => {
      advisor.refresh();
    });

    function onFilePicked(e: Event) {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (file) void advisor.loadGuideFile(file);
      input.value = "";
    }
    function onDrop(e: DragEvent) {
      dragging.value = false;
      const file = e.dataTransfer?.files?.[0];
      if (file) void advisor.loadGuideFile(file);
    }

    // ---- status helpers ----
    function skillHasIssue(skill: SkillComparison) {
      if (skill.status === "later") return false;
      return (
        skill.status !== "ok" ||
        skill.supports.some(
          (s) => s.status === "missing" || s.status === "low-tier",
        )
      );
    }
    // the comparison decides what counts as behind (stricter for plans)
    function itemHasIssue(row: ItemComparison) {
      return row.issue;
    }

    /**
     * Item image: the game's own when the source has it (official API), else
     * the app's item data (uniques by name, other items by base, without
     * magic affixes: "Sprouting Thawing Charm of the Copious").
     */
    function itemIcon(item: PobItem) {
      if (item.icon) return item.icon;
      const valid = (icon?: string) =>
        icon && icon !== "%NOT_FOUND%" ? icon : "";
      if (item.rarity === "UNIQUE") {
        const icon = valid(ITEM_BY_REF("UNIQUE", item.name)?.[0]?.icon);
        if (icon) return icon;
      }
      const words = item.base.replace(/ of .+$/i, "").split(" ");
      for (let i = 0; i < words.length; i++) {
        const icon = valid(
          ITEM_BY_REF("ITEM", words.slice(i).join(" "))?.[0]?.icon,
        );
        if (icon) return icon;
      }
      return "";
    }

    const statusIcon = (status: SkillComparison["status"]) =>
      ({
        ok: "fas fa-check-circle text-green-400",
        missing: "fas fa-times-circle text-red-400",
        "low-level": "fas fa-arrow-circle-down text-orange-400",
        "low-quality": "fas fa-arrow-circle-down text-orange-400",
        later: "fas fa-clock text-gray-500",
      })[status];

    const statusTitle = (status: SkillComparison["status"]) =>
      ({
        ok: t(":ok"),
        missing: t(":skill_missing"),
        "low-level": t(":skill_low_level"),
        "low-quality": t(":skill_low_quality"),
        later: t(":skill_later"),
      })[status];

    // the card icon sums up the gem and its supports
    function supportsToFix(skill: SkillComparison) {
      return skill.supports.some(
        (s) => s.status === "missing" || s.status === "low-tier",
      );
    }
    function skillIconClass(skill: SkillComparison) {
      if (skill.status === "ok" && supportsToFix(skill)) {
        return "fas fa-exclamation-circle text-orange-400";
      }
      return statusIcon(skill.status);
    }
    function skillIconTitle(skill: SkillComparison) {
      if (skill.status === "ok" && supportsToFix(skill)) {
        return t(":skill_supports_to_fix");
      }
      return statusTitle(skill.status);
    }

    function itemStatusIcon(row: ItemComparison) {
      switch (row.status) {
        case "ok":
          return "fas fa-check-circle text-green-400";
        case "missing":
          return "fas fa-times-circle text-red-400";
        case "later":
          return "fas fa-clock text-gray-500";
        case "extra":
          return "fas fa-minus-circle text-gray-600";
        default:
          return "fas fa-exclamation-circle text-orange-400";
      }
    }
    function itemStatusTitle(row: ItemComparison) {
      switch (row.status) {
        case "ok":
          return t(":ok");
        case "missing":
          return t(":item_missing");
        case "different-unique":
          return t(":item_other_unique");
        case "missing-stats":
          return t(":item_missing_stats");
        case "later":
          return t(":from_level", [row.guide?.minLevel]);
        default:
          return t(":item_extra");
      }
    }

    const supportPill = (status: SupportStatus) =>
      ({
        ok: "bg-green-900/30 text-green-200",
        missing: "bg-red-900/40 text-red-200",
        "low-tier": "bg-orange-900/40 text-orange-200",
        extra: "bg-gray-700/60 text-gray-300",
      })[status];
    const supportIcon = (status: SupportStatus) =>
      ({
        ok: "fas fa-check text-green-400",
        missing: "fas fa-times text-red-400",
        "low-tier": "fas fa-arrow-down text-orange-400",
        extra: "fas fa-plus text-gray-400",
      })[status];
    function supportLabel(support: Support) {
      // for a lower tier, show what the guide wants (the tooltip says what you have)
      if (support.status === "low-tier" && support.guide) {
        return support.guide.name;
      }
      return support.mine?.name ?? support.guide?.name ?? support.name;
    }
    function supportTitle(support: Support) {
      if (support.status === "low-tier") {
        return t(":support_low_tier_detail", [
          support.mine?.name ?? "",
          support.guide?.name ?? "",
        ]);
      }
      return t(`:support_${support.status}`);
    }

    function skillIcon(skill: SkillComparison) {
      if (skill.mine?.icon) return skill.mine.icon;
      const icon = ITEM_BY_REF("GEM", skill.name)?.[0]?.icon;
      return icon && icon !== "%NOT_FOUND%" ? icon : "";
    }
    function skillSubtitle(skill: SkillComparison) {
      if (skill.status === "later") {
        return t(":from_level", [skill.guide?.minLevel]);
      }
      if (!skill.mine) return t(":skill_missing");
      const parts = [t(":level_n", [skill.mine.level])];
      if (skill.guide?.level) parts.push(t(":guide_value", [skill.guide.level]));
      return parts.join(" · ");
    }

    // ---- sections ----
    const comparison = advisor.comparison;

    const visibleSkills = computed(() =>
      (comparison.value?.skills ?? []).filter(
        (s) => !onlyIssues.value || skillHasIssue(s),
      ),
    );
    const visibleItems = computed(() =>
      (comparison.value?.items ?? []).filter(
        (row) => !onlyIssues.value || itemHasIssue(row),
      ),
    );

    const summaryTiles = computed(() => {
      const issues = comparison.value?.issues;
      if (!issues) return [];
      return [
        {
          key: "skills",
          icon: "fas fa-gem",
          label: t(":sum_skills"),
          count: issues.skills,
        },
        {
          key: "gems",
          icon: "fas fa-level-down-alt",
          label: t(":sum_gem_levels"),
          count: issues.gemLevels,
        },
        {
          key: "supports",
          icon: "fas fa-link",
          label: t(":sum_supports"),
          count: issues.supports,
        },
        {
          key: "items",
          icon: "fas fa-shield-alt",
          label: t(":sum_items"),
          count: issues.items,
        },
        {
          key: "tree",
          icon: "fas fa-project-diagram",
          label: t(":sum_tree"),
          count: issues.tree,
        },
      ];
    });

    const mineStats = computed(() => advisor.character.value?.stats ?? {});
    const guideStats = computed(() => advisor.guide.value?.stats ?? {});

    function guideText(stat: string) {
      const value = guideStats.value[stat];
      return value !== undefined ? formatStat(stat, value) : "";
    }

    const statTiles = computed(() => {
      const mine = mineStats.value;
      const tiles: Array<{
        stat: string;
        label: string;
        value: string;
        guide: string;
      }> = [];
      const dpsStat = DPS_STATS.find((s) => (mine[s] ?? 0) > 0);
      if (dpsStat) {
        tiles.push({
          stat: dpsStat,
          label: "DPS",
          value: formatStat(dpsStat, mine[dpsStat]),
          guide: guideText(dpsStat),
        });
      }
      for (const { stat, label } of MAIN_STATS) {
        if (mine[stat] === undefined) continue;
        if (stat === "EnergyShield" && !mine[stat]) continue;
        tiles.push({
          stat,
          label: t(`:${label}`),
          value: formatStat(stat, mine[stat]),
          guide: guideText(stat),
        });
      }
      return tiles;
    });

    const resistances = computed(() =>
      RESISTS.filter(({ stat }) => mineStats.value[stat] !== undefined).map(
        ({ stat, label, emoji }) => {
          const value = Math.round(mineStats.value[stat]);
          const capped = value >= RESIST_CAP;
          return {
            stat,
            label: t(`:${label}`),
            emoji,
            value,
            fill: Math.max(0, Math.min(100, (value / RESIST_CAP) * 100)),
            color: capped
              ? "text-green-300"
              : value < 0
                ? "text-red-300"
                : "text-orange-300",
            bar: capped
              ? "bg-green-500"
              : value < 0
                ? "bg-red-500"
                : "bg-orange-400",
            note: capped
              ? t(":res_capped")
              : t(":res_to_cap", [RESIST_CAP - value]),
            noteColor: capped ? "text-green-300" : "text-gray-300",
          };
        },
      ),
    );

    return {
      t,
      ...advisor,
      comparison,
      characterInput,
      guideInput,
      dragging,
      onlyIssues,
      fileInput,
      onFilePicked,
      onDrop,
      sourceOptions: computed(() => [
        { id: "api" as const, label: t(":source_api") },
        { id: "file" as const, label: t(":source_file") },
        { id: "code" as const, label: t(":source_code") },
      ]),
      selectSource(source: "api" | "file" | "code") {
        advisor.setCharacterSource(source);
        if (source === "api") void advisor.loadApiCharacter();
        else if (source === "file" && advisor.selectedFile.value) {
          void advisor.loadCharacterFile(advisor.selectedFile.value);
        }
      },
      hasLevelStages: computed(() =>
        advisor.guideStages.value.some((s) => s.levelRange),
      ),
      guideTitle: computed(() => {
        const name = advisor.guidePlannerName.value;
        if (advisor.guideKind.value === "planner" && name) {
          return name.replace(/\.(zip|build)$/i, "");
        }
        const g = advisor.guide.value;
        return g
          ? t(":guide_pob_title", [g.ascendClassName || g.className, g.level])
          : t(":guide_pob");
      }),
      guideHasItems: computed(() =>
        (comparison.value?.items ?? []).some((row) => row.guide),
      ),
      summaryTiles,
      hasStats: computed(
        () => statTiles.value.length > 0 || resistances.value.length > 0,
      ),
      statTiles,
      resistances,
      dpsUnavailable: computed(
        () =>
          Object.keys(mineStats.value).length > 0 &&
          !DPS_STATS.some((s) => (mineStats.value[s] ?? 0) > 0),
      ),
      visibleSkills,
      visibleItems,
      skillHasIssue,
      itemHasIssue,
      itemIcon,
      skillIconClass,
      skillIconTitle,
      itemStatusIcon,
      itemStatusTitle,
      supportPill,
      supportIcon,
      supportLabel,
      supportTitle,
      skillIcon,
      skillSubtitle,
      rarityClass: (rarity: string) =>
        rarity === "UNIQUE"
          ? "text-unique"
          : rarity === "RARE"
            ? "text-rare"
            : rarity === "MAGIC"
              ? "text-magic"
              : "text-normal",
      formatDate: (ms: number) =>
        new Date(ms).toLocaleString(undefined, {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        }),
    };
  },
});
</script>

<style lang="postcss" scoped>
.section-title {
  @apply mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-gray-400;
}
.count {
  @apply rounded-full bg-gray-800 px-2 text-xs font-normal normal-case tracking-normal text-gray-300;
}
.tree-stat {
  @apply flex items-center gap-2 rounded-lg bg-gray-800 px-3 py-2 text-sm text-gray-400;
}
</style>
