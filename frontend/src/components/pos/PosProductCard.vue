<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { useMoney } from '@/composables/useMoney'
import type { Product, QuantityString } from '@/types'
import { formatQuantity, quantityGreaterThan } from '@/utils/quantity'

/**
 * One product on the Sell screen: image with its category badge, name, SKU, price, the stock still
 * free to sell (`remaining` = shop stock minus what is in the cart) and a "+" tile. The whole card is
 * one button that emits `add`; it is disabled when nothing is left, and rings when it is in the cart.
 */
const props = defineProps<{
  product: Product
  /** Stock still free to sell: the shop's stock minus the cart's quantity. */
  remaining: QuantityString
  inCart?: boolean
}>()
const emit = defineEmits<{ add: [] }>()

const { t, locale } = useI18n()
const { format } = useMoney()

const displayName = (item: { nameKm: string; nameEn: string | null }) =>
  locale.value === 'en' ? item.nameEn || item.nameKm : item.nameKm
const hasStock = () => quantityGreaterThan(props.remaining, '0')

/** Plays the "added" pop; restarts it when the card is tapped again before it ends. */
const card = ref<HTMLButtonElement | null>(null)
const popping = ref(false)
function onAdd() {
  emit('add')
  popping.value = false
  void card.value?.offsetWidth // reflow, so the same animation can start again
  popping.value = true
}
</script>

<template>
  <button
    ref="card"
    type="button"
    class="flex h-full w-full min-w-0 flex-col overflow-hidden rounded-xl bg-white text-left transition-[border-color,background-color,box-shadow] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 enabled:hover:border-brand-600 enabled:hover:bg-brand-50 enabled:hover:shadow-md enabled:hover:ring-2 enabled:hover:ring-brand-600 disabled:opacity-60 shadow-sm"
    :class="[
      inCart
        ? 'border-brand-600 shadow-lg ring-2 shadow-brand-600/40 ring-brand-600'
        : 'border-slate-200',
      popping && 'motion-safe:animate-card-pop',
    ]"
    :aria-label="`${t('pos.addItem')}: ${displayName(product)}`"
    :disabled="!hasStock()"
    @click="onAdd"
    @animationend.self="popping = false"
  >
    <!-- shrink-0: the picture keeps its height however tight the grid is. -->
    <div
      class="relative grid h-40 w-full shrink-0 place-items-center overflow-hidden sm:h-48"
      :class="product.thumbnailUrl ? 'bg-white' : 'bg-slate-100'"
    >
      <img
        v-if="product.thumbnailUrl"
        :src="product.imageUrl ?? product.thumbnailUrl"
        loading="lazy"
        class="absolute inset-0 size-full object-contain px-2 pt-9 pb-1"
        :alt="displayName(product)"
      />
      <span v-else class="text-4xl font-semibold text-slate-300" aria-hidden="true">{{
        displayName(product).slice(0, 1)
      }}</span>
      <span
        v-if="product.category"
        class="absolute top-2 right-2 max-w-[70%] truncate rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold text-white"
        >{{ displayName(product.category) }}</span
      >
    </div>
    <div class="flex min-w-0 flex-1 flex-col p-3">
      <strong
        class="line-clamp-2 min-h-6 text-base leading-6 font-bold text-slate-900"
        :title="`${displayName(product)} • ${product.code}`"
        >{{ displayName(product) }}</strong
      >
      <p class="truncate text-sm text-slate-400">{{ product.code }}</p>
      <div class="mt-auto flex w-full items-end justify-between gap-2 pt-4">
        <div class="min-w-0">
          <p class="truncate text-lg font-bold text-brand-600">{{ format(product.sellPrice) }}</p>
          <p
            class="truncate text-xs"
            :class="hasStock() ? 'text-slate-500' : 'font-semibold text-red-600'"
          >
            {{ t('pos.stock', { count: formatQuantity(remaining) }) }}
          </p>
        </div>
        <span
          class="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-2xl leading-none text-white"
          aria-hidden="true"
          >+</span
        >
      </div>
    </div>
  </button>
</template>
