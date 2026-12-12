<template>
  <div
    class="absolute inset-0 flex items-start justify-center overflow-y-auto bg-gray-800 px-8 pb-8 pt-24 text-gray-200"
  >
    <div class="flex w-full max-w-3xl flex-col gap-4">
      <div class="rounded bg-gray-900 p-6 text-center">
        <div class="text-2xl">{{ t(":home_title") }}</div>
        <i18n-t keypath="market.home_hint" tag="div" class="mt-2 text-gray-400">
          <span class="rounded bg-gray-700 px-1 text-white">{{ hotkey }}</span>
        </i18n-t>
        <div v-if="league" class="mt-1 text-sm text-gray-500">
          {{ league }}
        </div>
        <div v-else-if="leagueError" class="mt-1 text-sm text-red-400">
          {{ t(":no_current_league") }}
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import { AppConfig } from "@/web/Config";
import { PriceCheckWidget } from "@/web/overlay/interfaces";
import { useLeagues } from "@/web/background/Leagues";

export default defineComponent({
  setup() {
    const { t } = useI18nNs("market");
    const leagues = useLeagues();

    return {
      t,
      league: computed(() => leagues.selectedId.value),
      leagueError: computed(() => leagues.error.value),
      hotkey: computed(() => {
        const widget = AppConfig<PriceCheckWidget>("price-check")!;
        return widget.hotkey
          ? `${widget.hotkeyHold} + ${widget.hotkey}`
          : (widget.hotkeyLocked ?? "");
      }),
    };
  },
});
</script>
