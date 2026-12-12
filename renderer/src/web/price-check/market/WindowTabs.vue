<template>
  <nav
    class="font-exo2 flex h-11 shrink-0 items-stretch border-b border-gray-700 bg-gray-900 px-2"
  >
    <button
      v-for="tab in tabs"
      :key="tab.id"
      class="flex items-center gap-2 border-b-2 px-5 text-sm font-semibold"
      :class="
        modelValue === tab.id
          ? 'border-yellow-300 text-white'
          : 'border-transparent text-gray-400 hover:text-gray-200'
      "
      @click="$emit('update:modelValue', tab.id)"
    >
      <i :class="tab.icon" />
      {{ tab.label }}
    </button>
    <div class="flex-1" />
    <span class="self-center px-3 text-sm text-gray-500">{{ league }}</span>
    <button
      class="px-3 text-gray-400 hover:text-white"
      :title="t(':settings')"
      @click="$emit('settings')"
    >
      <i class="fas fa-cog" />
    </button>
  </nav>
</template>

<script lang="ts">
import { computed, defineComponent, PropType } from "vue";
import { useI18nNs } from "@/web/i18n";
import { useLeagues } from "@/web/background/Leagues";

export type WindowTab = "trade" | "rates" | "build" | "ai";

export default defineComponent({
  emits: ["update:modelValue", "settings"],
  props: {
    modelValue: {
      type: String as PropType<WindowTab>,
      required: true,
    },
  },
  setup() {
    const { t } = useI18nNs("market");
    const leagues = useLeagues();
    return {
      t,
      league: computed(() => leagues.selectedId.value ?? ""),
      tabs: computed(() => [
        { id: "trade" as const, label: t(":tab_trade"), icon: "fas fa-tags" },
        {
          id: "rates" as const,
          label: t(":tab_rates"),
          icon: "fas fa-exchange-alt",
        },
        {
          id: "build" as const,
          label: t(":tab_build"),
          icon: "fas fa-user-shield",
        },
        {
          id: "ai" as const,
          label: t(":tab_ai"),
          icon: "fas fa-robot",
        },
      ]),
    };
  },
});
</script>
