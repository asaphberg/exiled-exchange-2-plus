<template>
  <div
    class="font-exo2 flex h-full flex-col gap-3 bg-gray-800 p-4 text-gray-200"
  >
    <!-- header -->
    <header class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <h2 class="text-xl font-semibold text-white">{{ t(":rates_title") }}</h2>
      <span class="text-sm text-gray-500">poe.ninja · {{ league }}</span>
      <div class="flex-1" />
      <span class="text-sm text-gray-400">{{ updatedText }}</span>
      <button
        class="flex items-center gap-2 rounded-md bg-gray-700 px-3 py-1 text-sm hover:bg-gray-600 disabled:opacity-50"
        :disabled="isLoading"
        @click="refresh"
      >
        <i class="fas fa-sync-alt" :class="{ 'fa-spin': isLoading }" />
        {{ t(":refresh") }}
      </button>
    </header>

    <!-- categories + search -->
    <div class="flex flex-wrap items-center gap-2">
      <button
        v-for="cat in categories"
        :key="cat.url"
        class="rounded-full px-3 py-1 text-sm"
        :class="
          cat.url === categoryUrl
            ? 'bg-yellow-300 font-semibold text-gray-900'
            : 'bg-gray-900 text-gray-300 hover:bg-gray-700'
        "
        @click="categoryUrl = cat.url"
      >
        {{ cat.label }}
        <span class="ml-1 text-xs opacity-60">{{ cat.count }}</span>
      </button>
      <div class="flex-1" />
      <label class="flex items-center gap-2 rounded-md bg-gray-900 px-3 py-1">
        <i class="fas fa-search text-gray-500" />
        <input
          v-model="search"
          class="w-56 bg-transparent text-sm text-white placeholder-gray-500 outline-none"
          :placeholder="t(':search')"
        />
      </label>
    </div>

    <!-- columns to compare in -->
    <div
      class="flex flex-wrap items-center gap-2 rounded-lg bg-gray-900 px-3 py-2"
    >
      <span class="mr-1 text-sm text-gray-400">{{ t(":compare_in") }}</span>
      <button
        v-for="option in columnOptions"
        :key="option.id"
        class="flex h-9 w-9 items-center justify-center rounded-md border"
        :class="
          columns.includes(option.id)
            ? 'border-yellow-300 bg-gray-700'
            : 'border-transparent opacity-50 hover:opacity-100'
        "
        :title="option.name"
        @click="toggleColumn(option.id)"
      >
        <img :src="option.icon" class="h-7 w-7" />
      </button>
    </div>

    <!-- table -->
    <div class="min-h-0 flex-1 overflow-y-auto rounded-lg bg-gray-900">
      <div v-if="!rows.length" class="p-6 text-center text-gray-500">
        {{
          isLoading || !overviews.length ? t(":loading_rates") : t(":no_match")
        }}
      </div>
      <table v-else class="w-full text-sm">
        <thead class="sticky top-0 z-10 bg-gray-900">
          <tr class="border-b border-gray-700 text-gray-400">
            <th class="px-3 py-2 text-left font-normal">
              <button class="hover:text-white" @click="setSort('name')">
                {{ t(":col_item") }} {{ sortMark("name") }}
              </button>
            </th>
            <th
              v-for="col in columnInfos"
              :key="col.id"
              class="px-3 py-2 text-right font-normal"
            >
              <button
                class="inline-flex items-center gap-1 hover:opacity-80"
                :title="col.name"
                @click="setSort('value')"
              >
                <img :src="col.icon" class="h-7 w-7" />
                <span class="text-xs">{{ sortMark("value") }}</span>
              </button>
            </th>
            <th class="px-3 py-2 text-right font-normal">
              <button class="hover:text-white" @click="setSort('change')">
                {{ t(":col_change") }} {{ sortMark("change") }}
              </button>
            </th>
            <th class="px-3 py-2 text-right font-normal">
              <button
                class="inline-flex items-center gap-1 hover:text-white"
                @click="setSort('volume')"
              >
                {{ t(":col_volume") }}
                <img :src="divineIcon" class="h-4 w-4" />
                {{ sortMark("volume") }}
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in rows"
            :key="row.key"
            class="border-b border-gray-800 hover:bg-gray-800"
          >
            <td class="px-3 py-1.5">
              <div class="flex items-center gap-2">
                <img v-if="row.icon" :src="row.icon" class="h-7 w-7 shrink-0" />
                <div v-else class="h-7 w-7 shrink-0" />
                <span class="truncate">{{ row.name }}</span>
              </div>
            </td>
            <td
              v-for="(value, idx) in row.values"
              :key="idx"
              class="px-3 py-1.5 text-right tabular-nums"
              :class="value === 1 ? 'text-gray-500' : 'text-gray-100'"
            >
              {{ fmt(value) }}
            </td>
            <td
              class="px-3 py-1.5 text-right tabular-nums"
              :class="
                row.change == null || row.change === 0
                  ? 'text-gray-500'
                  : row.change > 0
                    ? 'text-green-400'
                    : 'text-red-400'
              "
            >
              <template v-if="row.change != null">
                {{ row.change > 0 ? "▲" : row.change < 0 ? "▼" : "" }}
                {{ Math.abs(Math.round(row.change)) }}%
              </template>
              <template v-else>—</template>
            </td>
            <td class="px-3 py-1.5 text-right tabular-nums text-gray-400">
              {{ row.volume != null ? fmt(row.volume) : "—" }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script lang="ts">
import {
  computed,
  defineComponent,
  onBeforeUnmount,
  onMounted,
  shallowRef,
} from "vue";
import { useI18nNs } from "@/web/i18n";
import { usePoeninja } from "@/web/background/Prices";
import { useLeagues } from "@/web/background/Leagues";
import { AppConfig } from "@/web/Config";
import { PriceCheckWidget } from "@/web/overlay/interfaces";
import { ITEM_BY_REF } from "@/assets/data";
import { formatAmount } from "./market";

const DEFAULT_COLUMNS = ["divine", "exalted", "chaos"];
const MAX_COLUMNS = 6;

function itemInfo(name: string) {
  const info = ITEM_BY_REF("ITEM", name)?.[0];
  return {
    name: info?.name ?? name,
    icon: info?.icon && info.icon !== "%NOT_FOUND%" ? info.icon : "",
  };
}

function humanize(url: string) {
  return url
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export default defineComponent({
  setup() {
    const { t } = useI18nNs("market");
    const {
      exchangeOverviews,
      lastLoadedAt,
      isLoading,
      refresh,
      queuePricesFetch,
      divineRates,
    } = usePoeninja();
    const leagues = useLeagues();
    const widget = computed(() => AppConfig<PriceCheckWidget>("price-check")!);

    const now = shallowRef(Date.now());
    let timer: ReturnType<typeof setInterval> | undefined;
    onMounted(() => {
      queuePricesFetch();
      timer = setInterval(() => {
        now.value = Date.now();
      }, 30_000);
    });
    onBeforeUnmount(() => clearInterval(timer));

    const categoryUrl = shallowRef("currency");
    const search = shallowRef("");
    const sortBy = shallowRef<"name" | "value" | "change" | "volume">("value");
    const sortDesc = shallowRef(true);

    const currencyLines = computed(
      () =>
        exchangeOverviews.value.find((o) => o.url === "currency")?.lines ?? [],
    );

    /** value of 1 unit of a currency (by trade id) in Divine Orbs */
    function columnDiv(id: string): number | undefined {
      if (id === "divine") return 1;
      const rate = divineRates.value[id];
      if (rate) return 1 / rate;
      return currencyLines.value.find((line) => line.id === id)?.primaryValue;
    }

    const columns = computed<string[]>({
      get: () => widget.value.marketRateColumns ?? DEFAULT_COLUMNS,
      set: (value) => {
        widget.value.marketRateColumns = value;
      },
    });
    function toggleColumn(id: string) {
      const current = columns.value;
      if (current.includes(id)) {
        if (current.length > 1) columns.value = current.filter((c) => c !== id);
      } else if (current.length < MAX_COLUMNS) {
        // keep the columns from the most to the least valuable
        columns.value = [...current, id].sort(
          (a, b) => (columnDiv(b) ?? 0) - (columnDiv(a) ?? 0),
        );
      }
    }

    // most traded currencies can be used as columns
    const columnOptions = computed(() => {
      const byVolume = [...currencyLines.value]
        .filter((line) => line.id)
        .sort(
          (a, b) => (b.volumePrimaryValue ?? 0) - (a.volumePrimaryValue ?? 0),
        )
        .slice(0, 16)
        .sort((a, b) => b.primaryValue - a.primaryValue);
      return byVolume.map((line) => ({
        id: line.id!,
        ...itemInfo(line.name),
      }));
    });

    const columnInfos = computed(() =>
      columns.value.map((id) => {
        const line = currencyLines.value.find((l) => l.id === id);
        const fallback: Record<string, string> = {
          divine: "Divine Orb",
          exalted: "Exalted Orb",
          chaos: "Chaos Orb",
        };
        return { id, ...itemInfo(line?.name ?? fallback[id] ?? id) };
      }),
    );

    const categories = computed(() =>
      exchangeOverviews.value.map((o) => ({
        url: o.url,
        label: o.url === "currency" ? t(":currency") : humanize(o.url),
        count: o.lines.length,
      })),
    );

    const rows = computed(() => {
      const overview = exchangeOverviews.value.find(
        (o) => o.url === categoryUrl.value,
      );
      if (!overview) return [];
      const needle = search.value.trim().toLowerCase();
      const colDivs = columns.value.map(columnDiv);

      const list = overview.lines
        .map((line) => {
          const info = itemInfo(line.name);
          return {
            key: line.detailsId,
            name: info.name,
            icon: info.icon,
            div: line.primaryValue,
            values: colDivs.map((div) =>
              div ? line.primaryValue / div : Number.NaN,
            ),
            change: line.sparkline?.totalChange ?? null,
            volume: line.volumePrimaryValue ?? null,
          };
        })
        .filter((row) => !needle || row.name.toLowerCase().includes(needle));

      const dir = sortDesc.value ? -1 : 1;
      list.sort((a, b) => {
        switch (sortBy.value) {
          case "name":
            return dir * a.name.localeCompare(b.name);
          case "change":
            return dir * ((a.change ?? -Infinity) - (b.change ?? -Infinity));
          case "volume":
            return dir * ((a.volume ?? -1) - (b.volume ?? -1));
          default:
            return dir * (a.div - b.div);
        }
      });
      return list;
    });

    function setSort(key: "name" | "value" | "change" | "volume") {
      if (sortBy.value === key) {
        sortDesc.value = !sortDesc.value;
      } else {
        sortBy.value = key;
        sortDesc.value = key !== "name";
      }
    }

    return {
      t,
      league: computed(() => leagues.selectedId.value ?? ""),
      overviews: exchangeOverviews,
      isLoading,
      refresh,
      categoryUrl,
      categories,
      search,
      columns,
      columnOptions,
      columnInfos,
      toggleColumn,
      rows,
      setSort,
      sortMark: (key: string) =>
        sortBy.value === key ? (sortDesc.value ? "▼" : "▲") : "",
      divineIcon: computed(() => itemInfo("Divine Orb").icon),
      updatedText: computed(() => {
        if (!lastLoadedAt.value) return "";
        const minutes = Math.floor((now.value - lastLoadedAt.value) / 60_000);
        return minutes < 1 ? t(":updated_now") : t(":updated_ago", [minutes]);
      }),
      fmt: (value: number) =>
        Number.isFinite(value) ? formatAmount(value) : "—",
    };
  },
});
</script>
