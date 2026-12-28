<script setup lang="ts" generic="T extends object">
import { useI18n } from 'vue-i18n'

import type { TableColumn } from '@/types'

withDefaults(
  defineProps<{
    columns: TableColumn<T>[]
    rows: T[]
    rowKey: keyof T & string
    loading?: boolean
    emptyText?: string
    maxHeight?: string
    /** Minimum table width, useful for dense tables that should scroll horizontally. */
    minWidth?: string
    /** No border or rounding: the table fills a card that already has them. */
    flush?: boolean
    /** Grow to fill a flex-column parent and scroll the rows inside (the header stays). */
    fill?: boolean
    /** Use fixed column sizing when columns provide explicit widths. */
    fixedLayout?: boolean
    /** Keep every header and cell on one line; the table grows wider and scrolls sideways. */
    nowrap?: boolean
    /** Extra classes for one row, e.g. highlight changed fields. */
    rowClass?: (row: T) => string | undefined
    /** Rows for which the `#expanded` slot shows a full-width row underneath (e.g. a short line's reason). */
    isExpanded?: (row: T) => boolean
  }>(),
  {
    loading: false,
    emptyText: '',
    maxHeight: undefined,
    minWidth: undefined,
    flush: false,
    grid: false,
    fill: false,
    fixedLayout: false,
    nowrap: false,
    rowClass: undefined,
    isExpanded: undefined,
  },
)

defineSlots<
  {
    [K in `cell-${keyof T & string}`]?: (props: { row: T; value: unknown }) => unknown
  } & {
    [K in `header-${keyof T & string}`]?: () => unknown
  } & {
    empty?: () => unknown
    expanded?: (props: { row: T }) => unknown
  }
>()

const { t } = useI18n()

const ALIGN = { left: 'text-left', right: 'text-right tabular', center: 'text-center' }
</script>

<template>
  <div
    class="min-w-0 bg-white"
    :class="[
      flush ? '' : 'rounded-xl border border-slate-300',
      fill ? 'min-h-0 flex-1' : '',
      maxHeight || fill ? 'overflow-auto overscroll-contain' : 'overflow-x-auto',
    ]"
    :style="maxHeight ? { maxHeight } : undefined"
  >
    <table
      class="w-full text-sm"
      :class="{ 'table-fixed': fixedLayout, 'whitespace-nowrap': nowrap }"
      :style="minWidth ? { minWidth } : undefined"
      :aria-busy="loading"
    >
      <!-- Sticky only matters when maxHeight makes this box scroll. The shadow is the header's bottom line. -->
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
        <tr v-if="loading">
          <td :colspan="columns.length" class="px-4 py-8 text-center text-slate-500">
            {{ t('common.loading') }}
          </td>
        </tr>
        <tr v-else-if="rows.length === 0">
          <td :colspan="columns.length" class="px-4 py-8 text-center text-slate-500">
            <slot name="empty">{{ emptyText || t('common.noData') }}</slot>
          </td>
        </tr>
        <template v-else>
          <template v-for="row in rows" :key="String(row[rowKey])">
            <tr class="hover:bg-slate-50" :class="rowClass?.(row)">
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
            <tr v-if="isExpanded?.(row)" data-testid="table-expanded-row">
              <td :colspan="columns.length" class="bg-slate-50/60 px-4 py-3">
                <slot name="expanded" :row="row" />
              </td>
            </tr>
          </template>
        </template>
      </tbody>
    </table>
  </div>
</template>
