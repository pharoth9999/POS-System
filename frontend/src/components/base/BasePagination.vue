<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import { pageItems } from '@/utils/pagination'

/**
 * Table footer: "Showing 1–20 of 248", a page-size select, and numbered pages with "…".
 * When every row fits on one page of the smallest size (e.g. 10 or fewer), only the
 * "Showing" text is shown: the page size and page buttons would change nothing.
 * Works with usePagination():
 *   <BasePagination :page="pager.page.value" :total-pages="pager.totalPages.value"
 *     :total="pager.total.value" :limit="pager.limit.value"
 *     @update:page="pager.goTo" @update:limit="pager.setLimit" />
 */
const props = withDefaults(
  defineProps<{
    page: number
    totalPages: number
    total: number
    limit: number
    limitOptions?: number[]
    disabled?: boolean
  }>(),
  { limitOptions: () => [10, 20, 50, 100], disabled: false },
)
const emit = defineEmits<{ 'update:page': [page: number]; 'update:limit': [limit: number] }>()

const { t } = useI18n()
const from = computed(() => (props.total ? (props.page - 1) * props.limit + 1 : 0))
const to = computed(() => Math.min(props.page * props.limit, props.total))
const items = computed(() => pageItems(props.page, props.totalPages))
/** Hidden while the rows fit on one page at every size, and we're on that page. */
const showControls = computed(
  () => props.total > Math.min(...props.limitOptions, props.limit) || props.page > 1,
)
const options = computed(() =>
  props.limitOptions.includes(props.limit)
    ? props.limitOptions
    : [...props.limitOptions, props.limit].sort((a, b) => a - b),
)

/** Borderless page buttons; the current page is solid brand blue with white text. */
const base =
  'grid size-9 place-items-center rounded-lg text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600'
/** Colours are separate so the current page's white text never competes with the grey. */
const button = `${base} text-slate-700 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent`
const current = `${base} bg-brand-600 font-semibold text-white shadow-xs hover:bg-brand-700`
</script>

<template>
  <!-- Centred on a phone: the text, "Per page", then the page numbers, each on its own line. -->
  <div
    class="flex flex-wrap items-center justify-center gap-3 px-4 py-3 text-sm text-slate-500 sm:justify-between"
  >
    <p class="w-full text-center sm:w-auto" aria-live="polite">{{ t('common.showing', { from, to, total }) }}</p>
    <div v-if="showControls" class="flex w-full flex-col items-center gap-2 sm:w-auto sm:flex-row sm:flex-wrap" data-testid="pagination-controls">
      <div class="flex items-center gap-2">
        <span aria-hidden="true">{{ t('common.perPage') }}</span>
        <!-- Same dropdown as every BaseSelect; it opens upwards from the table footer. -->
        <BaseSelect
          :model-value="String(limit)"
          :label="t('common.perPage')"
          placement="top"
          size="sm"
          :disabled="disabled"
          class="!w-20"
          @update:model-value="emit('update:limit', Number($event))"
        >
          <option v-for="option in options" :key="option" :value="String(option)">
            {{ option }}
          </option>
        </BaseSelect>
      </div>
      <nav class="flex items-center gap-1" :aria-label="t('common.pagination')">
        <button
          type="button"
          :class="button"
          :aria-label="t('common.previous')"
          :title="t('common.previous')"
          :disabled="disabled || page <= 1"
          @click="emit('update:page', page - 1)"
        >
          <BaseIcon name="chevron-left" class="size-5" />
        </button>
        <template v-for="(item, index) in items" :key="`${item}-${index}`">
          <span
            v-if="item === 'gap'"
            class="grid size-9 place-items-center text-sm text-slate-500"
            aria-hidden="true"
            >…</span
          >
          <button
            v-else
            type="button"
            :class="item === page ? current : button"
            :aria-current="item === page ? 'page' : undefined"
            :aria-label="t('common.goToPage', { page: item })"
            :disabled="disabled"
            @click="item !== page && emit('update:page', item)"
          >
            {{ item }}
          </button>
        </template>
        <button
          type="button"
          :class="button"
          :aria-label="t('common.next')"
          :title="t('common.next')"
          :disabled="disabled || page >= totalPages"
          @click="emit('update:page', page + 1)"
        >
          <BaseIcon name="chevron-right" class="size-5" />
        </button>
      </nav>
    </div>
  </div>
</template>
