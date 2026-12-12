<template>
  <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
    <div
      v-for="entry in converted"
      :key="entry.tag"
      class="flex items-center gap-1 whitespace-nowrap"
      :title="entry.name"
    >
      <img :src="entry.icon" :class="small ? 'h-5 w-5' : 'h-7 w-7'" />
      <span :class="small ? 'text-sm' : 'text-lg'">{{ entry.text }}</span>
      <span class="text-gray-500" :class="small ? 'text-xs' : 'text-sm'">{{
        entry.abbrev
      }}</span>
    </div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { usePoeninja } from "@/web/background/Prices";
import {
  DISPLAY_CURRENCIES,
  currencyIconByRef,
  currencyNameByRef,
  formatAmount,
} from "./market";

export default defineComponent({
  props: {
    /** value in Divine Orbs */
    valueDiv: {
      type: Number,
      required: true,
    },
    small: {
      type: Boolean,
      default: false,
    },
  },
  setup(props) {
    const { divineRates, dataVersion } = usePoeninja();

    const converted = computed(() => {
      void dataVersion.value;
      return DISPLAY_CURRENCIES.flatMap((currency) => {
        const rate =
          currency.tag === "divine" ? 1 : divineRates.value[currency.tag];
        if (!rate) return [];
        return [
          {
            tag: currency.tag,
            abbrev: currency.abbrev,
            name: currencyNameByRef(currency.ref),
            icon: currencyIconByRef(currency.ref),
            text: formatAmount(props.valueDiv * rate),
          },
        ];
      });
    });

    return { converted };
  },
});
</script>
