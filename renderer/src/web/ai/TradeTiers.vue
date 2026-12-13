<template>
  <div class="flex flex-col gap-3 rounded-lg bg-gray-900/70 p-3">
    <div v-if="state?.problem" class="text-sm text-orange-300">
      <i class="fas fa-exclamation-triangle mr-1" />{{
        t(`:problem_${state.problem.replace("-", "_")}`)
      }}
    </div>
    <div
      v-for="(fix, idx) in state?.fixes ?? []"
      :key="idx"
      class="text-xs text-orange-300"
    >
      <i class="fas fa-wrench mr-1" />{{ fixText(fix) }}
    </div>
    <div v-if="state?.widenedFrom" class="text-xs text-gray-400">
      <i class="fas fa-info-circle mr-1" />{{
        t(
          ":trade_widened",
          [state.category, state.widenedFrom],
          `Searching any ${state.category} with the guide's stats ({1} is only the author's example base).`,
        )
      }}
    </div>
    <div
      v-if="state?.loading && !state.tiers.length"
      class="flex items-center gap-2 text-sm text-gray-400"
    >
      <i class="fas fa-circle-notch fa-spin" /> {{ t(":trade_loading") }}
    </div>
    <div v-for="tier in state?.tiers ?? []" :key="tier.key">
      <div class="mb-2 flex flex-wrap items-baseline gap-x-2">
        <span class="text-sm font-semibold text-white">{{
          t(`:tier_${tier.key}`)
        }}</span>
        <span class="text-xs text-gray-500">{{
          tier.error ? tier.error : t(":tier_total", [tier.total])
        }}</span>
        <div class="flex-1" />
        <button
          v-if="tier.searchId"
          class="text-xs text-gray-400 hover:text-white"
          @click="openOnSite(tier.searchId)"
        >
          <i class="fas fa-external-link-alt mr-1" />{{ t(":trade_open") }}
        </button>
      </div>
      <div
        v-if="tier.results.length"
        class="grid gap-2"
        style="grid-template-columns: repeat(auto-fill, minmax(24rem, 1fr))"
      >
        <market-listing-card
          v-for="(result, idx) in tier.results"
          :key="result.id"
          :result="{ ...result, listedTimes: 1 }"
          :rank="idx + 1"
          :site-url="listingUrl(tier, result)"
        />
      </div>
      <div v-else-if="!tier.error" class="text-sm text-gray-500">
        {{ t(":tier_empty") }}
      </div>
    </div>
    <div
      v-if="state?.loading && state.tiers.length"
      class="flex items-center gap-2 text-xs text-gray-500"
    >
      <i class="fas fa-circle-notch fa-spin" /> {{ t(":trade_more") }}
    </div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import { poeWebApi } from "@/web/Config";
import MarketListingCard from "@/web/price-check/market/MarketListingCard.vue";
import { listingSearch, useAiAnalysis, type TradeTier } from "./analysis";
import type { PricingResult } from "@/web/price-check/trade/pathofexile-trade";
import type { SearchFix } from "./trade-fix";

export default defineComponent({
  components: { MarketListingCard },
  props: {
    slotName: { type: String, required: true },
  },
  setup(props) {
    const { t } = useI18nNs("ai");
    const ai = useAiAnalysis();
    return {
      t,
      state: computed(() => ai.trade[props.slotName]),
      fixText(fix: SearchFix) {
        if (fix.kind === "swapped") {
          return fix.reason === "weapon-only"
            ? t(
                ":fix_swapped_weapon_only",
                [fix.from, fix.to],
                `Fixed: "${fix.from}" only rolls on weapons; searching "${fix.to}" instead.`,
              )
            : t(
                ":fix_swapped_not_weapon",
                [fix.from, fix.to],
                `Fixed: "${fix.from}" does not roll on weapons; searching "${fix.to}" instead.`,
              );
        }
        return fix.reason === "weapon-only"
          ? t(
              ":fix_removed_weapon_only",
              [fix.from],
              `Left out: "${fix.from}" only rolls on weapons.`,
            )
          : t(
              ":fix_removed_no_listing",
              [fix.from],
              `Left out: "${fix.from}" — no listing of this item type has it.`,
            );
      },
      listingUrl(tier: TradeTier, result: PricingResult) {
        if (!tier.body || !result.accountName) return "";
        const league = encodeURIComponent(ai.league.value ?? "");
        const q = encodeURIComponent(
          JSON.stringify(listingSearch(tier.body, result)),
        );
        return `https://${poeWebApi()}/trade2/search/poe2/${league}?q=${q}`;
      },
      openOnSite(searchId: string) {
        const league = encodeURIComponent(ai.league.value ?? "");
        window.open(
          `https://${poeWebApi()}/trade2/search/poe2/${league}/${searchId}`,
        );
      },
    };
  },
});
</script>
