<script setup lang="ts" generic="T extends object">
import { useI18n } from 'vue-i18n'

import BaseSkeleton from '@/components/base/BaseSkeleton.vue'
import SkeletonGroup from '@/components/base/SkeletonGroup.vue'
import type { TableColumn } from '@/types'

withDefaults(
  defineProps<{
    columns: TableColumn<T>[]
    rows: T[]
    rowKey: keyof T & string
    /** Shows skeleton rows: as many as the table had, so paging doesn't make it jump. */
    loading?: boolean
    emptyText?: string
    /** Minimum table width, useful for dense tables that should scroll horizontally. */
    minWidth?: string
    /** No border or rounding: the table fills a card that already has them. */
    flush?: boolean
    /** Grow to fill a flex-column parent and scroll the rows inside (the header stays). */
    fill?: boolean
    /** Keep every header and cell on one line; the table grows wider and scrolls sideways. */
    nowrap?: boolean
    /** Extra classes for one row, e.g. highlight changed fields. */
    rowClass?: (row: T) => string | undefined
  }>(),
  {
    loading: false,
    emptyText: '',
    minWidth: undefined,
    flush: false,
    fill: false,
    nowrap: false,
    rowClass: undefined,
  },
)

defineSlots<
  {
    [K in `cell-${keyof T & string}`]?: (props: { row: T; value: unknown }) => unknown
  } & {
    [K in `header-${keyof T & string}`]?: () => unknown
  } & {
    empty?: () => unknown
  }
>()

const { t } = useI18n()

const ALIGN = { left: 'text-left', right: 'text-right tabular', center: 'text-center' }

/** Skeleton rows on the first load, when there are no rows to match. */
const SKELETON_ROWS = 8
const SKELETON_ALIGN = { left: '', right: 'ml-auto', center: 'mx-auto' }
</script>

<template>
  <div
    class="min-w-0 bg-white"
    :class="[
      flush ? '' : 'rounded-xl border border-slate-300',
      fill ? 'min-h-0 flex-1' : '',
      fill ? 'overflow-auto overscroll-contain' : 'overflow-x-auto',
    ]"
  >
    <table
      class="w-full text-sm"
      :class="{ 'whitespace-nowrap': nowrap }"
      :style="minWidth ? { minWidth } : undefined"
      :aria-busy="loading"
    >
      <!-- Sticky only matters when `fill` makes this box scroll. The shadow is the header's bottom line. -->
      <thead
        class="sticky top-0 z-10 bg-white text-slate-900 shadow-[0_1px_0_var(--color-slate-300)]"
      >
        <tr>
          <th
            v-for="column in columns"
            :key="column.key"
            scope="col"
            class="px-4 py-3"
            :style="column.width ? { width: column.width } : undefined"
            :class="[
              'font-bold',
              ALIGN[column.headerAlign ?? column.align ?? 'left'],
              column.headerClass,
              column.class,
            ]"
          >
            <slot :name="`header-${column.key}`">{{ column.label }}</slot>
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-300">
        <template v-if="loading">
          <tr v-for="n in rows.length || SKELETON_ROWS" :key="n" data-testid="skeleton-row">
            <td
              v-for="(column, index) in columns"
              :key="column.key"
              class="px-4 py-3"
              :class="column.class"
            >
              <SkeletonGroup v-if="n === 1 && index === 0">
                <BaseSkeleton class="h-6 w-3/4 min-w-12" />
              </SkeletonGroup>
              <BaseSkeleton
                v-else
                class="h-6 w-3/4 min-w-12"
                :class="SKELETON_ALIGN[column.align ?? 'left']"
              />
            </td>
          </tr>
        </template>
        <tr v-else-if="rows.length === 0">
          <td :colspan="columns.length" class="px-4 py-8 text-center text-slate-500">
            <slot name="empty">{{ emptyText || t('common.noData') }}</slot>
          </td>
        </tr>
        <template v-else>
          <template v-for="row in rows" :key="String(row[rowKey])">
            <tr :class="rowClass?.(row)">
              <td
                v-for="column in columns"
                :key="column.key"
                class="px-4 py-3"
                :style="column.width ? { width: column.width } : undefined"
                :class="[ALIGN[column.align ?? 'left'], column.class]"
              >
                <slot :name="`cell-${column.key}`" :row="row" :value="row[column.key]">
                  {{ row[column.key] }}
                </slot>
              </td>
            </tr>
          </template>
        </template>
      </tbody>
    </table>
  </div>
</template>
