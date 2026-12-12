<template>
  <article
    class="font-exo2 flex h-full flex-col overflow-hidden rounded-lg border border-gray-700 bg-gray-900 hover:border-gray-500"
  >
    <!-- price -->
    <header class="flex items-center gap-2 px-3 pt-2">
      <span class="w-7 shrink-0 text-xs tabular-nums text-gray-500"
        >#{{ rank }}</span
      >
      <img :src="currencyIcon" class="h-7 w-7 shrink-0" />
      <span class="text-2xl font-semibold tabular-nums text-white">{{
        amountText
      }}</span>
      <span class="truncate text-base text-gray-400">{{ currencyLabel }}</span>
      <div class="flex-1" />
      <span
        v-if="diffPct !== null"
        class="shrink-0 rounded-full px-2 py-0.5 text-sm font-semibold tabular-nums"
        :class="
          diffPct === 0
            ? 'bg-gray-700 text-gray-300'
            : diffPct < 0
              ? 'bg-green-900/60 text-green-300'
              : 'bg-red-900/60 text-red-300'
        "
        :title="t(':vs_center', [centerLabel])"
        >{{ diffPct > 0 ? "+" : diffPct < 0 ? "−" : ""
        }}{{ Math.abs(diffPct) }}%</span
      >
    </header>
    <!-- conversion, seller status, age -->
    <div
      class="flex flex-wrap items-center gap-x-2 px-3 pb-2 pl-12 text-xs text-gray-400"
    >
      <span v-if="convertedText" class="tabular-nums"
        >≈ {{ convertedText }}</span
      >
      <span v-else-if="priceDiv === undefined" class="text-gray-500">{{
        t(":no_rate")
      }}</span>
      <span class="text-gray-600">·</span>
      <span class="inline-flex items-center gap-1">
        <span class="h-2 w-2 rounded-full" :class="statusColor" />
        {{
          result.isInstantBuyout
            ? t(":status_instant")
            : t(`:status_${result.accountStatus}`)
        }}
      </span>
      <span class="text-gray-600">·</span>
      <span>{{ result.relativeDate }}</span>
      <span
        v-if="result.listedTimes > 2"
        class="rounded bg-gray-700 px-1 text-gray-200"
        >{{ t(":listed_times", [result.listedTimes]) }}</span
      >
      <span
        v-if="result.isMine"
        class="rounded bg-gray-200 px-1 text-gray-900"
        >{{ t(":you") }}</span
      >
      <span v-if="seller" class="truncate text-gray-500">{{ seller }}</span>
    </div>
    <!-- the item as shown on the trade site -->
    <div
      class="font-poe-sc flex flex-1 border-t border-gray-800 bg-black/40 p-2"
    >
      <tooltip-item
        v-if="result.displayItem"
        :result="result"
        :empty-affixes="emptyAffixes"
        fill
      >
        <template v-if="siteUrl" #below-image>
          <button
            class="font-exo2 flex items-center justify-center gap-1 rounded bg-gray-700 px-1 py-1 text-xs text-gray-100 hover:bg-gray-600"
            :title="
              t(
                ':open_listing_hint',
                'Opens the trade site filtered to this seller and price',
              )
            "
            @click.stop="openSite"
          >
            <i class="fas fa-external-link-alt" />
            {{ t(":open_listing", "View on site") }}
          </button>
        </template>
      </tooltip-item>
      <div v-else class="p-4 text-gray-500">—</div>
    </div>
  </article>
</template>

<script lang="ts">
import { computed, defineComponent, PropType } from "vue";
import { useI18nNs } from "@/web/i18n";
import { usePoeninja } from "@/web/background/Prices";
import { AppConfig } from "@/web/Config";
import { PriceCheckWidget } from "@/web/overlay/interfaces";
import TooltipItem from "../trade/TooltipItem.vue";
import type { PricingResult } from "../trade/pathofexile-trade";
import { currencyIconByTag, formatAmount } from "./market";
import { ItemCategory, ItemRarity } from "@/parser";
import { itemBaseMaxModifiersOfType } from "../filters/create-stat-filters";

const SHORT_CURRENCY: Record<string, string> = {
  divine: "div",
  exalted: "ex",
  chaos: "c",
};

export default defineComponent({
  components: { TooltipItem },
  props: {
    result: {
      type: Object as PropType<PricingResult & { listedTimes: number }>,
      required: true,
    },
    priceDiv: {
      type: Number,
      default: undefined,
    },
    /** value the margin is centered on (average or median), in div */
    centerValue: {
      type: Number,
      default: undefined,
    },
    centerLabel: {
      type: String,
      default: "",
    },
    rank: {
      type: Number,
      required: true,
    },
    // category of the checked item, to know how many affixes fit
    category: {
      type: String as PropType<ItemCategory>,
      default: undefined,
    },
    /** trade site link that shows this listing, when there is one */
    siteUrl: {
      type: String,
      default: "",
    },
  },
  setup(props) {
    const { t } = useI18nNs("market");
    const { divineRates } = usePoeninja();
    const widget = computed(() => AppConfig<PriceCheckWidget>("price-check")!);

    return {
      t,
      openSite() {
        if (props.siteUrl) window.open(props.siteUrl);
      },
      currencyIcon: computed(() =>
        currencyIconByTag(props.result.priceCurrencyTag),
      ),
      amountText: computed(() => formatAmount(props.result.priceAmount)),
      currencyLabel: computed(
        () =>
          SHORT_CURRENCY[props.result.priceCurrencyTag] ??
          props.result.priceCurrency,
      ),
      // the same price in the other main currency
      convertedText: computed(() => {
        const div = props.priceDiv;
        if (div === undefined) return "";
        const exRate = divineRates.value.exalted;
        const tag = props.result.priceCurrencyTag;
        if (tag === "divine") {
          return exRate ? `${formatAmount(div * exRate)} ex` : "";
        }
        if (tag === "exalted" || div >= 1 || !exRate) {
          return `${formatAmount(div)} div`;
        }
        return `${formatAmount(div * exRate)} ex`;
      }),
      emptyAffixes: computed(() => {
        const display = props.result.displayItem;
        const counts = display?.affixCounts;
        if (
          !display ||
          !counts ||
          (display.rarity !== ItemRarity.Rare &&
            display.rarity !== ItemRarity.Magic)
        ) {
          return undefined;
        }
        const max = itemBaseMaxModifiersOfType(props.category, display.rarity);
        return {
          prefixes: Math.max(0, max - counts.prefixes),
          suffixes: Math.max(0, max - counts.suffixes),
        };
      }),
      diffPct: computed(() => {
        if (props.priceDiv === undefined || !props.centerValue) return null;
        return Math.round((props.priceDiv / props.centerValue - 1) * 100);
      }),
      statusColor: computed(() => {
        if (props.result.isInstantBuyout) return "bg-blue-400";
        switch (props.result.accountStatus) {
          case "online":
            return "bg-green-400";
          case "afk":
            return "bg-orange-400";
          default:
            return "bg-red-500";
        }
      }),
      seller: computed(() => {
        const mode = widget.value.showSeller;
        if (!mode) return "";
        return mode === "ign" ? props.result.ign : props.result.accountName;
      }),
    };
  },
});
</script>
