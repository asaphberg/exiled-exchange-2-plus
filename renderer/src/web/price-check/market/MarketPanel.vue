<template>
  <div class="font-exo2 flex min-h-0 flex-1 flex-col gap-3">
    <!-- Summary -->
    <section class="rounded-lg bg-gray-900 px-4 py-3">
      <div v-if="!stats" class="py-2 text-gray-500">
        <i v-if="loading" class="fas fa-dna fa-spin mr-2" />
        {{ loading ? t(":loading") : t(":no_prices") }}
      </div>
      <template v-else>
        <div class="flex flex-wrap items-end gap-x-10 gap-y-3">
          <div>
            <div
              class="text-xs font-semibold uppercase tracking-wider text-gray-500"
            >
              {{ t(":average") }}
            </div>
            <div class="flex items-baseline gap-2 text-yellow-300">
              <span class="text-4xl font-semibold tabular-nums leading-none">{{
                averageParts.value
              }}</span>
              <span class="text-xl">{{ averageParts.unit }}</span>
            </div>
            <div class="mt-1 text-sm tabular-nums text-gray-400">
              ≈ {{ averageOthers }}
            </div>
          </div>
          <div class="flex gap-2">
            <div
              v-for="kpi in kpis"
              :key="kpi.key"
              class="min-w-[6.5rem] rounded-md bg-gray-800 px-3 py-1.5"
            >
              <div class="text-xs text-gray-500">{{ kpi.label }}</div>
              <div class="text-base font-semibold tabular-nums text-gray-100">
                {{ kpi.value }}
              </div>
            </div>
          </div>
          <div class="ml-auto text-right text-xs leading-tight text-gray-500">
            <i v-if="loading" class="fas fa-dna fa-spin mr-1" />
            {{ t(":sample", [stats.count]) }}<br />{{ t(":sample_hint") }}
          </div>
        </div>
      </template>
    </section>

    <!-- Margin controls -->
    <section
      class="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg bg-gray-900 px-4 py-2.5"
    >
      <div class="flex items-center gap-2">
        <span class="text-sm font-semibold text-gray-200">{{
          t(":margin")
        }}</span>
        <label
          class="flex items-center rounded-md bg-gray-800 px-2 py-1"
          :title="t(':below')"
        >
          <span class="text-gray-400">−</span>
          <input
            v-model.number="belowPct"
            type="number"
            min="0"
            max="100"
            step="5"
            class="w-10 bg-transparent text-center tabular-nums text-white"
          />
          <span class="text-gray-400">%</span>
        </label>
        <label
          class="flex items-center rounded-md bg-gray-800 px-2 py-1"
          :title="t(':above')"
        >
          <span class="text-gray-400">+</span>
          <input
            v-model.number="abovePct"
            type="number"
            min="0"
            max="1000"
            step="5"
            class="w-10 bg-transparent text-center tabular-nums text-white"
          />
          <span class="text-gray-400">%</span>
        </label>
      </div>
      <div class="flex items-center gap-2 text-sm">
        <span class="text-gray-400">{{ t(":center_label") }}</span>
        <div class="flex rounded-md bg-gray-800 p-0.5">
          <button
            v-for="option in centerOptions"
            :key="option"
            class="rounded px-2.5 py-0.5"
            :class="
              center === option
                ? 'bg-gray-600 text-white'
                : 'text-gray-400 hover:text-gray-200'
            "
            @click="center = option"
          >
            {{ t(option === "average" ? ":center_average" : ":center_median") }}
          </button>
        </div>
      </div>
      <div v-if="range" class="text-sm text-gray-400">
        {{ t(":range") }}
        <b class="tabular-nums text-gray-100">{{ autoText(range.low) }}</b>
        –
        <b class="tabular-nums text-gray-100">{{ autoText(range.high) }}</b>
      </div>
      <div class="flex-1" />
      <ui-checkbox
        v-if="outsideCount"
        v-model="showOutside"
        class="text-sm text-gray-300"
        >{{ t(":show_outside", [outsideCount]) }}</ui-checkbox
      >
    </section>

    <!-- Listings -->
    <div class="min-h-0 flex-1 overflow-y-auto pr-1">
      <section v-for="group in groups" :key="group.key" class="mb-4">
        <h3
          class="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-gray-400"
        >
          {{ group.title }}
          <span
            class="rounded-full bg-gray-700 px-2 text-xs font-normal normal-case tracking-normal text-gray-200"
            >{{ group.entries.length }}</span
          >
        </h3>
        <div
          v-if="!group.entries.length"
          class="rounded-lg border border-dashed border-gray-600 p-3 text-sm text-gray-400"
        >
          {{ t(":empty_margin") }}
        </div>
        <!-- same-size cards: every row as tall as the tallest card -->
        <div
          v-else
          class="grid auto-rows-fr gap-3"
          style="grid-template-columns: repeat(auto-fill, minmax(27rem, 1fr))"
        >
          <market-listing-card
            v-for="entry in group.entries"
            :key="entry.result.id"
            :result="entry.result"
            :price-div="entry.priceDiv"
            :rank="entry.rank"
            :category="item.category"
            :center-value="centerValue"
            :center-label="centerName"
          />
        </div>
      </section>
    </div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, PropType } from "vue";
import { useI18nNs } from "@/web/i18n";
import { usePoeninja } from "@/web/background/Prices";
import { AppConfig } from "@/web/Config";
import { PriceCheckWidget } from "@/web/overlay/interfaces";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import type { PricingResult } from "../trade/pathofexile-trade";
import type { ParsedItem } from "@/parser";
import MarketListingCard from "./MarketListingCard.vue";
import { computeMarketStats, formatAmount, marginRange } from "./market";

type Listing = PricingResult & { listedTimes: number };
interface Entry {
  result: Listing;
  priceDiv: number | undefined;
  rank: number;
  zone: "inside" | "below" | "above" | "unknown";
}

const UNIT: Record<string, string> = { div: "div", exalted: "ex", chaos: "c" };

export default defineComponent({
  components: { MarketListingCard, UiCheckbox },
  props: {
    item: {
      type: Object as PropType<ParsedItem>,
      required: true,
    },
    results: {
      type: Array as PropType<Listing[]>,
      required: true,
    },
    loading: {
      type: Boolean,
      default: false,
    },
  },
  setup(props) {
    const { t } = useI18nNs("market");
    const { tradeCurrencyToDiv, autoCurrency, divineRates, dataVersion } =
      usePoeninja();
    const widget = computed(() => AppConfig<PriceCheckWidget>("price-check")!);

    function pctModel(key: "marketBelowPct" | "marketAbovePct", max: number) {
      return computed<number>({
        get: () => widget.value[key],
        set(value) {
          if (typeof value !== "number" || !Number.isFinite(value)) return;
          widget.value[key] = Math.min(max, Math.max(0, value));
        },
      });
    }
    const belowPct = pctModel("marketBelowPct", 100);
    const abovePct = pctModel("marketAbovePct", 1000);
    const showOutside = computed<boolean>({
      get: () => widget.value.marketShowOutside,
      set: (value) => {
        widget.value.marketShowOutside = value;
      },
    });
    const center = computed<"average" | "median">({
      get: () => widget.value.marketCenter ?? "average",
      set: (value) => {
        widget.value.marketCenter = value;
      },
    });

    function autoParts(valueDiv: number) {
      const value = autoCurrency(valueDiv);
      return {
        value: formatAmount(value.min),
        unit: UNIT[value.currency] ?? value.currency,
      };
    }
    function autoText(valueDiv: number) {
      const parts = autoParts(valueDiv);
      return `${parts.value} ${parts.unit}`;
    }

    const priced = computed(() => {
      void dataVersion.value;
      return props.results.map((result) => ({
        result,
        priceDiv:
          result.priceAmount > 0
            ? tradeCurrencyToDiv(result.priceCurrencyTag, result.priceAmount)
            : undefined,
      }));
    });

    const stats = computed(() =>
      computeMarketStats(
        priced.value.flatMap((entry) =>
          entry.priceDiv === undefined ? [] : [entry.priceDiv],
        ),
      ),
    );
    const centerValue = computed(() =>
      stats.value ? stats.value[center.value] : undefined,
    );
    const range = computed(() =>
      centerValue.value !== undefined
        ? marginRange(centerValue.value, belowPct.value, abovePct.value)
        : null,
    );

    const entries = computed<Entry[]>(() => {
      const sorted = [...priced.value].sort(
        (a, b) =>
          (a.priceDiv ?? Number.POSITIVE_INFINITY) -
          (b.priceDiv ?? Number.POSITIVE_INFINITY),
      );
      return sorted.map((entry, idx) => {
        let zone: Entry["zone"] = "unknown";
        if (entry.priceDiv !== undefined && range.value) {
          zone =
            entry.priceDiv < range.value.low
              ? "below"
              : entry.priceDiv > range.value.high
                ? "above"
                : "inside";
        }
        return { ...entry, rank: idx + 1, zone };
      });
    });

    const outsideCount = computed(
      () => entries.value.filter((e) => e.zone !== "inside").length,
    );

    const groups = computed(() => {
      const byZone = (zone: Entry["zone"]) =>
        entries.value.filter((e) => e.zone === zone);
      if (!stats.value) {
        return [
          { key: "all", title: t(":section_all"), entries: entries.value },
        ];
      }
      const out = [
        {
          key: "inside",
          title: t(":section_inside"),
          entries: byZone("inside"),
        },
      ];
      if (showOutside.value) {
        for (const [key, title] of [
          ["below", t(":section_below")],
          ["above", t(":section_above")],
          ["unknown", t(":section_unknown")],
        ] as const) {
          const list = byZone(key);
          if (list.length) out.push({ key, title, entries: list });
        }
      }
      return out;
    });

    return {
      t,
      belowPct,
      abovePct,
      showOutside,
      center,
      centerValue,
      centerName: computed(() =>
        t(center.value === "average" ? ":legend_average" : ":legend_median"),
      ),
      centerOptions: ["average", "median"] as const,
      stats,
      range,
      outsideCount,
      groups,
      autoText,
      averageParts: computed(() =>
        stats.value ? autoParts(stats.value.average) : { value: "", unit: "" },
      ),
      // the average in the other main currencies
      averageOthers: computed(() => {
        if (!stats.value) return "";
        const v = stats.value.average;
        const main = autoCurrency(v).currency;
        const parts: string[] = [];
        if (main !== "div") parts.push(`${formatAmount(v)} div`);
        if (main !== "exalted" && divineRates.value.exalted) {
          parts.push(`${formatAmount(v * divineRates.value.exalted)} ex`);
        }
        if (divineRates.value.chaos) {
          parts.push(`${formatAmount(v * divineRates.value.chaos)} c`);
        }
        return parts.join(" · ");
      }),
      kpis: computed(() =>
        stats.value
          ? [
              {
                key: "median",
                label: t(":median"),
                value: autoText(stats.value.median),
              },
              {
                key: "min",
                label: t(":min"),
                value: autoText(stats.value.min),
              },
              {
                key: "max",
                label: t(":max"),
                value: autoText(stats.value.max),
              },
            ]
          : [],
      ),
    };
  },
});
</script>
