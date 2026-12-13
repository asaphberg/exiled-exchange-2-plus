<template>
  <div
    class="font-exo2 flex h-full flex-col gap-4 overflow-y-auto bg-gray-800 p-4 text-gray-200"
  >
    <div class="grid grid-cols-1 gap-4 xl:grid-cols-3">
      <!-- ============ provider and key ============ -->
      <section class="card">
        <header class="flex items-center gap-3">
          <i class="fas fa-robot text-gray-500" />
          <h2 class="text-base font-semibold text-white">
            {{ t(":provider") }}
          </h2>
          <div class="flex-1" />
          <div class="flex rounded-md bg-gray-800 p-0.5 text-xs">
            <button
              v-for="option in providers"
              :key="option.id"
              class="rounded px-2 py-0.5"
              :class="
                provider === option.id
                  ? 'bg-gray-600 text-white'
                  : 'text-gray-400 hover:text-gray-200'
              "
              @click="provider = option.id"
            >
              {{ option.label }}
            </button>
          </div>
        </header>

        <label class="flex items-center gap-2 text-sm">
          <span class="w-16 text-gray-400">{{ t(":model") }}</span>
          <select
            v-model="model"
            class="min-w-0 flex-1 rounded-md bg-gray-800 px-2 py-1 disabled:text-gray-500"
            :disabled="!modelOptions.length"
          >
            <option v-if="modelHint" value="" disabled>{{ modelHint }}</option>
            <option v-for="m in modelOptions" :key="m" :value="m">
              {{ m }}
            </option>
          </select>
          <button
            v-if="provider !== 'anthropic' && hasKey"
            type="button"
            class="rounded-md px-1.5 text-gray-400 hover:text-white"
            :title="t(':models_refresh')"
            @click="refreshModels"
          >
            <i
              class="fas fa-sync-alt"
              :class="{ 'fa-spin': currentModelsLoading }"
            />
          </button>
        </label>

        <div v-if="!status" class="text-sm text-red-300">
          <i class="fas fa-exclamation-triangle mr-1" />{{ t(":no_backend") }}
        </div>
        <div v-else-if="!status.encryption" class="text-sm text-red-300">
          <i class="fas fa-exclamation-triangle mr-1" />{{
            t(":no_encryption")
          }}
        </div>
        <template v-else>
          <div
            v-if="hasKey && !editingKey"
            class="flex items-center gap-2 rounded-lg bg-gray-800 px-3 py-2 text-sm"
          >
            <i class="fas fa-lock text-green-400" />
            <span class="flex-1 text-gray-200">{{ t(":key_saved") }}</span>
            <button class="link-btn" @click="editingKey = true">
              {{ t(":key_change") }}
            </button>
            <button class="link-btn text-red-300" @click="removeKey">
              {{ t(":key_remove") }}
            </button>
          </div>
          <form
            v-else
            class="flex gap-2"
            autocomplete="off"
            @submit.prevent="submitKey"
          >
            <input
              v-model="keyInput"
              type="password"
              autocomplete="new-password"
              spellcheck="false"
              class="min-w-0 flex-1 rounded-md bg-gray-800 px-2 py-1.5 font-sans text-sm"
              :placeholder="
                t(
                  provider === 'anthropic'
                    ? ':key_placeholder_claude'
                    : `:key_placeholder_${provider}`,
                )
              "
            />
            <button
              type="submit"
              class="rounded-md bg-gray-700 px-3 text-sm hover:bg-gray-600 disabled:opacity-50"
              :disabled="!keyInput.trim()"
            >
              {{ t(":key_save") }}
            </button>
            <button
              v-if="hasKey"
              type="button"
              class="link-btn"
              @click="cancelKeyEdit"
            >
              {{ t(":cancel") }}
            </button>
          </form>
          <p class="text-xs leading-relaxed text-gray-500">
            <i class="fas fa-shield-alt mr-1" />{{ t(":key_privacy") }}
          </p>
        </template>
      </section>

      <!-- ============ what the AI receives ============ -->
      <section
        class="card"
        :class="{ 'ring-2 ring-yellow-300': dragging }"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
      >
        <header class="flex items-center gap-3">
          <i class="fas fa-layer-group text-gray-500" />
          <h2 class="text-base font-semibold text-white">
            {{ t(":inputs") }}
          </h2>
        </header>
        <ul class="flex flex-col gap-2 text-sm">
          <li class="input-row">
            <i :class="checkIcon(Boolean(character))" />
            <span class="shrink-0 whitespace-nowrap text-gray-400">{{
              t(":input_character")
            }}</span>
            <span class="truncate text-white">{{ characterLine }}</span>
          </li>
          <li class="input-row">
            <i :class="checkIcon(Boolean(guide))" />
            <span class="shrink-0 whitespace-nowrap text-gray-400">{{
              t(":input_guide")
            }}</span>
            <span class="truncate text-white">{{ guideLine }}</span>
          </li>
          <li class="input-row">
            <i :class="checkIcon(notesLength > 0, true)" />
            <span class="shrink-0 whitespace-nowrap text-gray-400">{{
              t(":input_notes")
            }}</span>
            <span v-if="notesLength" class="truncate text-white">
              {{ notesName }}
              <span class="text-gray-500">
                ·
                {{
                  t(":notes_size", [formatInt(notesLength), notesTrade.length])
                }}
              </span>
            </span>
            <span v-else class="text-gray-500">{{ t(":notes_missing") }}</span>
            <div class="flex-1" />
            <button
              v-if="hasNotesFile"
              class="link-btn"
              :title="t(':notes_show_file')"
              @click="showNotesFile"
            >
              <i class="fas fa-folder-open" />
            </button>
            <button class="link-btn" @click="notesInput?.click()">
              {{ t(":notes_open") }}
            </button>
            <button
              v-if="notesLength"
              class="link-btn text-red-300"
              @click="clearNotes"
            >
              <i class="fas fa-times" />
            </button>
            <input
              ref="notesInput"
              type="file"
              accept=".md,.markdown,.txt"
              class="hidden"
              @change="onNotesPicked"
            />
          </li>
        </ul>
        <form class="flex gap-2" @submit.prevent="generateNotes">
          <input
            v-model="pageUrl"
            type="url"
            spellcheck="false"
            class="min-w-0 flex-1 rounded-md bg-gray-800 px-2 py-1.5 text-sm"
            :placeholder="t(':page_url_placeholder')"
            :disabled="pageBusy"
          />
          <button
            type="submit"
            class="flex items-center gap-1.5 rounded-md bg-gray-700 px-3 text-sm hover:bg-gray-600 disabled:opacity-50"
            :disabled="pageBusy || !pageUrl.trim()"
          >
            <i
              class="fas"
              :class="pageBusy ? 'fa-circle-notch fa-spin' : 'fa-spider'"
            />
            {{
              pageBusy ? t(":page_reading", [pageElapsed]) : t(":page_generate")
            }}
          </button>
        </form>
        <p v-if="pageError" class="text-sm text-red-300">
          <i class="fas fa-exclamation-triangle mr-1" />{{ pageErrorText }}
        </p>
        <p
          v-if="!character || !guide"
          class="rounded-lg bg-gray-800 p-2 text-sm text-gray-400"
        >
          <i class="fas fa-info-circle mr-1" />{{ t(":need_build_tab") }}
        </p>
        <p v-else class="text-xs text-gray-500">{{ t(":notes_hint") }}</p>
      </section>

      <!-- ============ analyze ============ -->
      <section class="card">
        <header class="flex items-center gap-3">
          <i class="fas fa-brain text-gray-500" />
          <h2 class="text-base font-semibold text-white">
            {{ t(":analyze_title") }}
          </h2>
          <div class="flex-1" />
          <select
            v-model="language"
            class="rounded-md bg-gray-800 px-2 py-0.5 text-xs"
          >
            <option value="pt">Português</option>
            <option value="en">English</option>
          </select>
        </header>
        <button
          class="flex items-center justify-center gap-2 rounded-lg py-3 text-base font-semibold"
          :class="
            canAnalyze
              ? 'bg-yellow-300 text-gray-900 hover:bg-yellow-200'
              : 'cursor-not-allowed bg-gray-700 text-gray-400'
          "
          :disabled="!canAnalyze"
          @click="analyze"
        >
          <template v-if="busy">
            <i class="fas fa-circle-notch fa-spin" />
            {{ t(":analyzing", [elapsed]) }}
          </template>
          <template v-else>
            <i class="fas fa-magic" /> {{ t(":analyze") }}
          </template>
        </button>
        <p class="text-xs text-gray-500">
          <template v-if="blocker">{{ blocker }}</template>
          <template v-else>{{
            t(":size_estimate", [formatInt(estimatedTokens)])
          }}</template>
        </p>
      </section>
    </div>

    <div
      v-if="error"
      class="bg-red-950/40 flex items-start gap-2 rounded-xl border border-red-900/70 p-3 text-sm text-red-200"
    >
      <i class="fas fa-exclamation-triangle mt-0.5" />
      <div>
        <div class="font-semibold">{{ errorText }}</div>
        <div v-if="error.message && showRawError" class="text-xs text-red-300">
          {{ error.message }}
        </div>
      </div>
    </div>

    <!-- ============ results ============ -->
    <div
      v-if="!result && !busy"
      class="rounded-xl border border-dashed border-gray-600 p-8 text-center text-gray-400"
    >
      <i class="fas fa-robot mb-2 block text-2xl text-gray-600" />
      {{ t(":empty") }}
    </div>

    <template v-if="result">
      <section class="rounded-xl bg-gray-900 p-4">
        <div class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 class="section-title mb-0">{{ t(":summary") }}</h3>
          <div class="flex-1" />
          <span class="text-xs text-gray-500">{{ metaLine }}</span>
        </div>
        <div v-if="isStale" class="mb-2 text-xs text-orange-300">
          <i class="fas fa-history mr-1" />{{ t(":stale") }}
        </div>
        <p class="text-base leading-relaxed text-gray-100">
          {{ result.summary }}
        </p>
        <div
          v-if="result.correct_choices.length"
          class="mt-3 flex flex-col gap-1.5"
        >
          <div
            class="text-xs font-semibold uppercase tracking-wider text-gray-500"
          >
            {{ t(":correct_choices") }}
          </div>
          <div
            v-for="(choice, idx) in result.correct_choices"
            :key="idx"
            class="flex items-start gap-2 text-sm text-gray-300"
          >
            <i class="fas fa-check-circle mt-0.5 text-green-400" />
            <span>{{ choice }}</span>
          </div>
        </div>
      </section>

      <section v-if="actionGroups.length" class="rounded-xl bg-gray-900 p-4">
        <div class="mb-3 flex flex-wrap gap-1 border-b border-gray-700">
          <button
            v-for="group in actionGroups"
            :key="group.priority"
            class="-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-semibold uppercase tracking-wider"
            :class="
              currentGroup?.priority === group.priority
                ? 'border-yellow-300 text-white'
                : 'border-transparent text-gray-400 hover:text-gray-200'
            "
            @click="priorityTab = group.priority"
          >
            <span class="h-2.5 w-2.5 rounded-full" :class="group.dot" />
            {{ group.label }}
            <span class="count">{{ group.actions.length }}</span>
          </button>
        </div>
        <div v-if="currentGroup" class="flex flex-col gap-3">
          <div
            v-for="action in currentGroup.actions"
            :key="action.title"
            class="rounded-lg border border-gray-700/60 bg-gray-800 p-3"
          >
            <div class="flex items-start gap-3">
              <div
                class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-900"
              >
                <i
                  :class="categoryIcon(action.category)"
                  class="text-gray-300"
                />
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-semibold text-white">{{
                    action.title
                  }}</span>
                  <span class="pill" :class="costClass(action.cost)">
                    {{ t(`:cost_${action.cost}`) }}
                  </span>
                  <span
                    v-if="action.slot"
                    class="pill bg-gray-700 text-gray-300"
                  >
                    {{ action.slot }}
                  </span>
                </div>
                <p class="mt-1 text-sm text-gray-300">{{ action.reason }}</p>
                <p v-if="action.how" class="mt-1 text-sm text-gray-400">
                  <span class="font-semibold text-gray-300">{{
                    t(":how")
                  }}</span>
                  {{ action.how }}
                </p>
              </div>
              <button
                v-if="tradeSlot(action)"
                class="shrink-0 rounded-md bg-gray-700 px-3 py-1.5 text-sm hover:bg-gray-600"
                @click="toggleTrade(tradeSlot(action)!)"
              >
                <i class="fas fa-search-dollar mr-1" />
                {{
                  openTrade[tradeSlot(action)!]
                    ? t(":trade_hide")
                    : t(":trade_show")
                }}
              </button>
            </div>
            <trade-tiers
              v-if="tradeSlot(action) && openTrade[tradeSlot(action)!]"
              :slot-name="tradeSlot(action)!"
              class="mt-3"
            />
          </div>
        </div>
      </section>

      <!-- ============ upgrades ============ -->
      <section v-if="result.upgrades.length" class="rounded-xl bg-gray-900 p-4">
        <h3 class="section-title">
          <i class="fas fa-arrow-circle-up text-green-400" />
          {{ t(":upgrades") }}
          <span class="count">{{ result.upgrades.length }}</span>
        </h3>
        <p class="-mt-1 mb-3 text-xs text-gray-500">
          {{ t(":upgrades_hint") }}
        </p>
        <div class="flex flex-col gap-3">
          <div
            v-for="upgrade in result.upgrades"
            :key="upgrade.slot"
            class="rounded-lg border border-gray-700/60 bg-gray-800 p-3"
          >
            <div class="flex items-start gap-3">
              <span
                class="mt-2 h-2.5 w-2.5 shrink-0 rounded-full"
                :class="priorityDot(upgrade.priority)"
                :title="t(`:priority_${upgrade.priority}`)"
              />
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span class="pill bg-gray-700 text-gray-200">{{
                    upgrade.slot
                  }}</span>
                  <span class="font-semibold text-white">{{
                    upgrade.goal
                  }}</span>
                </div>
                <div class="mt-1 text-xs text-gray-500">
                  {{ t(":upgrade_current") }}:
                  <span class="text-gray-300">{{
                    currentItem(upgrade.slot)
                  }}</span>
                </div>
                <div class="mt-2 flex flex-wrap gap-1.5">
                  <span
                    v-for="(target, idx) in upgradeTargets(upgrade)"
                    :key="idx"
                    class="pill"
                    :class="
                      target.missing
                        ? 'bg-gray-700 text-gray-400 line-through'
                        : 'bg-sky-900/40 text-sky-100'
                    "
                    :title="target.missing ? t(':upgrade_stat_missing') : ''"
                    >{{ target.label }}</span
                  >
                </div>
              </div>
              <button
                class="shrink-0 rounded-md bg-gray-700 px-3 py-1.5 text-sm hover:bg-gray-600"
                @click="toggleUpgrade(upgrade)"
              >
                <i class="fas fa-search-dollar mr-1" />
                {{ upgradeOpen(upgrade) ? t(":trade_hide") : t(":trade_show") }}
              </button>
            </div>
            <trade-tiers
              v-if="upgradeOpen(upgrade)"
              :slot-name="`upgrade:${upgrade.slot}`"
              class="mt-3"
            />
          </div>
        </div>
      </section>
    </template>

    <section v-if="otherTradeSlots.length" class="rounded-xl bg-gray-900 p-4">
      <h3 class="section-title">
        {{ result ? t(":other_searches") : t(":guide_searches") }}
      </h3>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="slot in otherTradeSlots"
          :key="slot"
          class="rounded-full px-3 py-1 text-sm"
          :class="
            openTrade[slot]
              ? 'bg-yellow-300 text-gray-900'
              : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
          "
          @click="toggleTrade(slot)"
        >
          {{ slot }}
        </button>
      </div>
      <template v-for="slot in otherTradeSlots" :key="slot">
        <trade-tiers v-if="openTrade[slot]" :slot-name="slot" class="mt-3" />
      </template>
    </section>
  </div>
</template>

<script lang="ts">
import {
  computed,
  defineComponent,
  onBeforeUnmount,
  onMounted,
  reactive,
  shallowRef,
  watch,
} from "vue";
import { useI18nNs } from "@/web/i18n";
import { useBuildAdvisor } from "@/web/build/advisor";
import { searchForSlot, useAiAnalysis, type AiAction } from "./analysis";
import type { AiUpgrade } from "./upgrade-search";
import TradeTiers from "./TradeTiers.vue";

const CATEGORY_ICONS: Record<string, string> = {
  skill: "fas fa-gem",
  support: "fas fa-link",
  gem_level: "fas fa-level-up-alt",
  item: "fas fa-shield-alt",
  flask: "fas fa-flask",
  passive: "fas fa-project-diagram",
  defense: "fas fa-heart",
  gameplay: "fas fa-gamepad",
};

export default defineComponent({
  components: { TradeTiers },
  setup() {
    const { t } = useI18nNs("ai");
    const ai = useAiAnalysis();
    const advisor = useBuildAdvisor();
    const keyInput = shallowRef("");
    const pageUrl = shallowRef(ai.notesUrl.value);
    const editingKey = shallowRef(false);
    const dragging = shallowRef(false);
    const notesInput = shallowRef<HTMLInputElement | null>(null);
    const openTrade = reactive<Record<string, boolean>>({});
    const now = shallowRef(Date.now());
    let timer: ReturnType<typeof setInterval> | undefined;

    onMounted(async () => {
      await ai.loadStatus();
      if (ai.provider.value !== "anthropic") {
        void ai.loadModels(ai.provider.value);
      }
    });
    onBeforeUnmount(() => clearInterval(timer));
    // one clock for both waits (analysis and reading the guide page)
    watch(
      () => ai.busy.value || ai.pageBusy.value,
      (waiting) => {
        clearInterval(timer);
        if (waiting) {
          now.value = Date.now();
          timer = setInterval(() => (now.value = Date.now()), 1000);
        }
      },
    );

    async function submitKey() {
      const key = keyInput.value.trim();
      // clear the field whatever happens: the key is not kept in the page
      keyInput.value = "";
      if (!key) return;
      if (await ai.saveKey(ai.provider.value, key)) editingKey.value = false;
    }
    function cancelKeyEdit() {
      keyInput.value = "";
      editingKey.value = false;
    }
    async function removeKey() {
      await ai.saveKey(ai.provider.value, null);
    }

    function generateNotes() {
      void ai.loadNotesFromUrl(pageUrl.value);
    }

    function onNotesPicked(e: Event) {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (file) void ai.loadNotesFile(file);
      input.value = "";
    }
    function onDrop(e: DragEvent) {
      dragging.value = false;
      const file = e.dataTransfer?.files?.[0];
      if (file) void ai.loadNotesFile(file);
    }

    const character = advisor.character;
    const guide = advisor.guide;

    const blocker = computed(() => {
      if (!ai.status.value) return t(":no_backend");
      if (!ai.hasKey.value) return t(":need_key");
      if (!ai.model.value) return t(":need_model");
      if (!ai.context.value) return t(":need_build_tab");
      return "";
    });

    const estimatedTokens = computed(() =>
      Math.round(ai.context.value.length / 3.8),
    );

    const errorText = computed(() => {
      const code = ai.error.value?.code ?? "";
      const known = [
        "invalid-key",
        "rate-limit",
        "overloaded",
        "model-not-found",
        "refusal",
        "max-tokens",
        "no-key",
        "encryption-unavailable",
        "bad-answer",
        "bad-request",
        "forbidden",
      ];
      return known.includes(code) ? t(`:error_${code}`) : t(":error_failed");
    });

    const PRIORITY_STYLE = {
      high: { label: t(":priority_high"), dot: "bg-red-400" },
      medium: { label: t(":priority_medium"), dot: "bg-orange-400" },
      low: { label: t(":priority_low"), dot: "bg-gray-400" },
    };
    const actionGroups = computed(() => {
      const actions = ai.result.value?.actions ?? [];
      return (["high", "medium", "low"] as const)
        .map((priority) => ({
          priority,
          ...PRIORITY_STYLE[priority],
          actions: actions.filter((a) => a.priority === priority),
        }))
        .filter((g) => g.actions.length);
    });

    const priorityTab = shallowRef<"high" | "medium" | "low">("high");
    // the chosen tab, or the first one with actions
    const currentGroup = computed(
      () =>
        actionGroups.value.find((g) => g.priority === priorityTab.value) ??
        actionGroups.value[0],
    );
    watch(ai.result, () => {
      priorityTab.value = actionGroups.value[0]?.priority ?? "high";
    });

    // upgrade cards start open; their searches start right after an analysis
    const closedUpgrades = reactive<Record<string, boolean>>({});
    function upgradeOpen(upgrade: AiUpgrade) {
      return !closedUpgrades[upgrade.slot];
    }
    function toggleUpgrade(upgrade: AiUpgrade) {
      closedUpgrades[upgrade.slot] = upgradeOpen(upgrade);
      // analyses saved earlier have not searched yet
      if (upgradeOpen(upgrade) && !ai.trade[`upgrade:${upgrade.slot}`]) {
        void ai.searchUpgrade(upgrade);
      }
    }
    function upgradeTargets(upgrade: AiUpgrade) {
      const searched = ai.trade[`upgrade:${upgrade.slot}`]?.targets;
      return upgrade.stats.map((stat, idx) => {
        const hashes = (stat.text.match(/#/g) ?? []).length;
        const label =
          hashes > 1
            ? `${stat.text} (${t(":stat_avg", [stat.min])})`
            : stat.min > 0
              ? `≥ ${stat.text.replace("#", String(stat.min))}`
              : stat.text;
        return { label, missing: Boolean(searched && !searched[idx]?.tradeId) };
      });
    }
    function currentItem(slot: string) {
      const row = advisor.comparison.value?.items.find((r) => r.slot === slot);
      if (!row?.mine) return t(":upgrade_empty_slot");
      const { name, base } = row.mine;
      return name && name !== base ? `${name} (${base})` : base;
    }

    function tradeSlot(action: AiAction) {
      if (action.category !== "item" && action.category !== "flask") {
        return undefined;
      }
      return searchForSlot(ai.notesTrade.value, action.slot)
        ? action.slot
        : undefined;
    }

    const otherTradeSlots = computed(() => {
      const used = new Set(
        (ai.result.value?.actions ?? [])
          .map(tradeSlot)
          .filter((s): s is string => Boolean(s))
          .map((s) => searchForSlot(ai.notesTrade.value, s)?.slot),
      );
      return [
        ...new Set(
          ai.notesTrade.value.map((s) => s.slot).filter((s) => !used.has(s)),
        ),
      ];
    });

    function toggleTrade(slot: string) {
      openTrade[slot] = !openTrade[slot];
      if (openTrade[slot] && !ai.trade[slot]) void ai.searchTiers(slot);
    }

    const formatInt = (n: number) =>
      new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(n);

    return {
      t,
      ...ai,
      character,
      guide,
      keyInput,
      editingKey,
      pageUrl,
      generateNotes,
      pageElapsed: computed(() =>
        Math.max(0, Math.round((now.value - ai.pageStartedAt.value) / 1000)),
      ),
      pageErrorText: computed(() => {
        const err = ai.pageError.value;
        if (!err) return "";
        return ["bad-url", "no-crawl4ai", "timeout"].includes(err.code)
          ? t(`:page_error_${err.code}`)
          : `${t(":page_error_failed")} (${err.message})`;
      }),
      dragging,
      notesInput,
      openTrade,
      providers: [
        { id: "anthropic" as const, label: "Claude" },
        { id: "openai" as const, label: "OpenAI" },
        { id: "google" as const, label: "Gemini" },
      ],
      modelHint: computed(() => {
        const p = ai.provider.value;
        if (p === "anthropic") return "";
        if (!ai.hasKey.value) return t(":models_need_key");
        if (ai.modelsLoading[p]) return t(":models_loading");
        return ai.listedModels[p].length ? "" : t(":models_empty");
      }),
      modelOptions: computed(() => {
        const p = ai.provider.value;
        return p === "anthropic"
          ? (ai.status.value?.claudeModels ?? [])
          : ai.listedModels[p];
      }),
      currentModelsLoading: computed(() => {
        const p = ai.provider.value;
        return p !== "anthropic" && ai.modelsLoading[p];
      }),
      refreshModels() {
        const p = ai.provider.value;
        if (p !== "anthropic") void ai.loadModels(p);
      },
      submitKey,
      cancelKeyEdit,
      removeKey,
      onNotesPicked,
      onDrop,
      characterLine: computed(() => {
        const c = character.value;
        if (!c) return t(":missing");
        const name = advisor.characterName.value;
        return `${name ? `${name} · ` : ""}${c.ascendClassName || c.className} · ${t(":level_n", [c.level])}`;
      }),
      guideLine: computed(() => {
        if (!guide.value) return t(":missing");
        const stage = advisor.effectiveStage.value?.title;
        return stage
          ? `${ai.guideTitle.value} · ${stage}`
          : ai.guideTitle.value;
      }),
      checkIcon: (ok: boolean, optional = false) =>
        ok
          ? "fas fa-check-circle text-green-400"
          : optional
            ? "fas fa-minus-circle text-gray-500"
            : "fas fa-times-circle text-red-400",
      canAnalyze: computed(() => !blocker.value && !ai.busy.value),
      blocker,
      estimatedTokens,
      elapsed: computed(() =>
        Math.max(0, Math.round((now.value - ai.startedAt.value) / 1000)),
      ),
      errorText,
      showRawError: computed(
        () => !["no-key", "invalid-key"].includes(ai.error.value?.code ?? ""),
      ),
      metaLine: computed(() => {
        const m = ai.result.value?.meta;
        if (!m) return "";
        const at = new Date(m.at).toLocaleString(undefined, {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        });
        return t(":meta", [
          m.model,
          formatInt(m.inputTokens),
          formatInt(m.outputTokens),
          Math.round(m.ms / 1000),
          at,
        ]);
      }),
      isStale: computed(() => {
        const m = ai.result.value?.meta;
        const c = character.value;
        if (!m || !c) return false;
        return m.level !== c.level || m.guide !== ai.guideTitle.value;
      }),
      actionGroups,
      priorityTab,
      currentGroup,
      categoryIcon: (category: string) =>
        CATEGORY_ICONS[category] ?? "fas fa-lightbulb",
      costClass: (cost: string) =>
        ({
          free: "bg-green-900/50 text-green-200",
          cheap: "bg-sky-900/50 text-sky-200",
          moderate: "bg-orange-900/50 text-orange-200",
          expensive: "bg-red-900/50 text-red-200",
        })[cost] ?? "bg-gray-700 text-gray-300",
      tradeSlot,
      otherTradeSlots,
      upgradeOpen,
      toggleUpgrade,
      upgradeTargets,
      currentItem,
      priorityDot: (priority: string) =>
        priority === "high"
          ? "bg-red-400"
          : priority === "medium"
            ? "bg-orange-400"
            : "bg-gray-400",
      toggleTrade,
      formatInt,
    };
  },
});
</script>

<style lang="postcss" scoped>
.card {
  @apply flex flex-col gap-3 rounded-xl bg-gray-900 p-4;
}
.section-title {
  @apply mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-gray-400;
}
.count {
  @apply rounded-full bg-gray-800 px-2 text-xs font-normal normal-case tracking-normal text-gray-300;
}
.input-row {
  @apply flex items-center gap-2 rounded-lg bg-gray-800 px-3 py-2;
}
.link-btn {
  @apply shrink-0 whitespace-nowrap rounded px-1.5 text-xs text-gray-400 hover:text-white;
}
.pill {
  @apply rounded-full px-2 py-0.5 text-xs;
}
</style>
