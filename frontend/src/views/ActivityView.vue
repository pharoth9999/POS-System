<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import ActivityActionBadge from '@/components/activity/ActivityActionBadge.vue'
import ActivityDetailsDrawer from '@/components/activity/ActivityDetailsDrawer.vue'
import ActivitySummary from '@/components/activity/ActivitySummary.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIconButton from '@/components/base/BaseIconButton.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import WheelDatePicker from '@/components/base/WheelDatePicker.vue'
import { useAuditText } from '@/composables/useAuditText'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { activityService } from '@/services/activityService'
import { toApiError } from '@/services/api'
import { userService } from '@/services/userService'
import { useSettingsStore } from '@/stores/settingsStore'
import {
  type ActivityQuery,
  AUDIT_AREAS,
  type AuditArea,
  type AuditEntry,
  type TableColumn,
  type User,
} from '@/types'
import { ACTIVITY_PERIODS, type ActivityPeriod, activityRange } from '@/utils/audit'
import { cambodiaToday } from '@/utils/dashboard'
import { formatDate } from '@/utils/formatDate'
import { fetchAllPages } from '@/utils/pagination'

/**
 * Activity (admin): the audit log of everyone, newest first, filtered by person, type and date
 * and paged by the backend (GET /activity). The eye (a whole card on a phone) opens the entry.
 */
type Row = AuditEntry & { item?: never; summary?: never; open?: never }

const { t } = useI18n()
const toast = useToast()
const settings = useSettingsStore()
const text = useAuditText()
const pager = usePagination({ limit: 20 })

const rows = ref<Row[]>([])
const loading = ref(false)
const users = ref<User[]>([])
const selected = ref<AuditEntry | null>(null)
let request = 0

const userId = ref('')
const area = ref<'' | AuditArea>('')
const period = ref<ActivityPeriod>('all')
const range = ref({ from: '', to: '' })
const invalidRange = computed(
  () => period.value === 'custom' && range.value.from > range.value.to,
)
const filtered = computed(() => Boolean(userId.value || area.value || period.value !== 'all'))

const query = computed<ActivityQuery>(() => ({
  ...pager.query.value,
  ...(userId.value ? { userId: userId.value } : {}),
  ...(area.value ? { area: area.value } : {}),
  ...(period.value === 'custom' ? range.value : activityRange(period.value)),
}))

function periodLabel(option: ActivityPeriod) {
  if (option === 'all') return t('salesHistory.clearDate')
  if (option === '7d' || option === '30d') return t(`activity.periods.${option}`)
  return t(`dashboard.periods.${option}`)
}

const columns = computed<TableColumn<Row>[]>(() => [
  { key: 'createdAt', label: t('activity.date'), class: 'whitespace-nowrap' },
  { key: 'actor', label: t('activity.person') },
  { key: 'action', label: t('activity.action') },
  { key: 'item', label: t('activity.item') },
  { key: 'summary', label: t('activity.changed') },
  { key: 'open', label: '', align: 'right' },
])

const time = (value: string) => formatDate(value, 'time', settings.intlLocale)
const date = (value: string) => formatDate(value, 'date', settings.intlLocale)
/** "Today, 03:42 PM" on a card, where the date has little room. */
function shortDate(value: string) {
  const isToday = date(value) === date(`${cambodiaToday()}T00:00:00+07:00`)
  return `${isToday ? t('dashboard.periods.today') : date(value)}, ${time(value)}`
}

async function load() {
  const current = ++request
  loading.value = true
  try {
    const result = await activityService.list(query.value)
    if (current !== request) return
    pager.setMeta(result.meta)
    if (pager.page.value > pager.totalPages.value) {
      pager.goTo(pager.totalPages.value)
      return
    }
    rows.value = result.items
  } catch (error: unknown) {
    if (current !== request) return
    rows.value = []
    toast.error(t(toApiError(error).isNetworkError ? 'errors.network' : 'activity.loadError'))
  } finally {
    if (current === request) loading.value = false
  }
}

function clearFilters() {
  userId.value = ''
  area.value = ''
  period.value = 'all'
}

watch(
  period,
  (value) => {
    const { from = '', to = '' } = activityRange(value)
    if (value === 'custom') range.value = { from, to }
  },
  { flush: 'sync' },
)
watch([userId, area, period, range], pager.resetToFirstPage, { flush: 'sync', deep: true })
watch(
  query,
  () => {
    if (!invalidRange.value) return void load()
    // Drop an answer still on its way: it belongs to the previous dates.
    request++
    loading.value = false
    rows.value = []
  },
  { immediate: true },
)

onMounted(async () => {
  void text.loadNames()
  try {
    users.value = await fetchAllPages(userService.list)
  } catch {
    // The person filter is optional; the list still loads without it.
  }
})
</script>

<template>
  <div class="flex h-page min-h-[36rem] flex-col">
    <section
      class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-xs"
    >
      <div class="flex shrink-0 flex-wrap items-end justify-end gap-3 p-4">
        <p class="w-full text-sm text-slate-500 md:mr-auto md:w-auto md:self-center">
          {{ t('common.total') }} • {{ t('activity.count', pager.total.value) }}
        </p>
        <!-- The three filters share one row, smaller on a phone. -->
        <div class="flex w-full gap-2 md:w-auto md:gap-3">
          <div class="min-w-0 flex-1 md:w-50 md:flex-none">
            <BaseSelect v-model="userId" :label="t('activity.person')" class="max-md:!gap-1 max-md:!px-2 max-md:!text-sm" data-testid="activity-person">
              <option value="">{{ t('activity.allPeople') }}</option>
              <option v-for="user in users" :key="user.id" :value="user.id">
                {{ user.fullName }}
              </option>
            </BaseSelect>
          </div>
          <div class="min-w-0 flex-1 md:w-50 md:flex-none">
            <BaseSelect v-model="area" :label="t('activity.type')" class="max-md:!gap-1 max-md:!px-2 max-md:!text-sm" data-testid="activity-type">
              <option value="">{{ t('activity.allTypes') }}</option>
              <option v-for="option in AUDIT_AREAS" :key="option" :value="option">
                {{ t(`activity.areas.${option}`) }}
              </option>
            </BaseSelect>
          </div>
          <div class="min-w-0 flex-1 md:w-50 md:flex-none">
            <BaseSelect v-model="period" :label="t('activity.date')" class="max-md:!gap-1 max-md:!px-2 max-md:!text-sm" data-testid="activity-period">
              <option v-for="option in ACTIVITY_PERIODS" :key="option" :value="option">
                {{ periodLabel(option) }}
              </option>
            </BaseSelect>
          </div>
        </div>
        <template v-if="period === 'custom'">
          <div class="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-slate-700">
            <span aria-hidden="true">{{ t('reports.from') }}</span>
            <WheelDatePicker
              v-model="range.from"
              :label="t('reports.from')"
              :max="cambodiaToday()"
              data-testid="activity-from"
            />
          </div>
          <div class="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-slate-700">
            <span aria-hidden="true">{{ t('reports.to') }}</span>
            <WheelDatePicker
              v-model="range.to"
              :label="t('reports.to')"
              :max="cambodiaToday()"
              data-testid="activity-to"
            />
          </div>
        </template>
        <BaseButton
          v-if="filtered"
          variant="ghost"
          data-testid="activity-clear"
          @click="clearFilters"
        >
          {{ t('activity.clear') }}
        </BaseButton>
        <p v-if="invalidRange" role="alert" class="w-full text-right text-sm text-red-700">
          {{ t('reports.invalidRange') }}
        </p>
      </div>

      <!-- Phone: one card per entry, as on Users. -->
      <div class="min-h-0 flex-1 overflow-y-auto px-4 pb-4 md:hidden" :aria-busy="loading">
        <p v-if="loading" class="py-8 text-center text-sm text-slate-500">
          {{ t('common.loading') }}
        </p>
        <div v-else-if="rows.length === 0" class="py-8 text-center text-sm text-slate-500">
          <p>{{ t(filtered ? 'activity.emptyFiltered' : 'activity.empty') }}</p>
          <p v-if="filtered">{{ t('activity.emptyHint') }}</p>
        </div>
        <ul v-else class="space-y-3">
          <li v-for="row in rows" :key="row.id">
            <button
              type="button"
              class="w-full space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-left text-sm"
              data-testid="activity-card"
              @click="selected = row"
            >
              <span class="flex flex-wrap items-center justify-between gap-2">
                <ActivityActionBadge :action="row.action" :label="text.actionLabel(row)" />
                <span class="text-xs text-slate-500">{{ shortDate(row.createdAt) }}</span>
              </span>
              <span class="block break-words">
                <span class="font-semibold text-slate-900">{{ text.recordName(row) }}</span>
                <span class="ml-1 text-xs text-slate-500">{{ text.recordNote(row) }}</span>
              </span>
              <span class="block"><ActivitySummary :entry="row" :text="text" /></span>
              <span class="block text-xs text-slate-500">{{
                t('activity.byPerson', { name: text.personName(row) })
              }}</span>
            </button>
          </li>
        </ul>
      </div>

      <div
        class="mx-4 mb-4 hidden min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-300 md:flex"
      >
        <BaseTable
          :columns="columns"
          :rows="rows"
          :loading="loading"
          row-key="id"
          flush
          fill
          min-width="56rem"
          :row-class="() => 'hover:bg-brand-50'"
        >
          <template #empty>
            <p>{{ t(filtered ? 'activity.emptyFiltered' : 'activity.empty') }}</p>
            <p v-if="filtered">{{ t('activity.emptyHint') }}</p>
          </template>
          <template #cell-createdAt="{ row }">
            <p class="font-semibold text-slate-900">{{ time(row.createdAt) }}</p>
            <p class="text-xs text-slate-500">{{ date(row.createdAt) }}</p>
          </template>
          <template #cell-actor="{ row }">
            <p class="font-semibold text-slate-900">{{ text.personName(row) }}</p>
            <p v-if="row.actor" class="text-xs text-slate-500">
              {{ t(`roles.${row.actor.role}`) }}
            </p>
          </template>
          <template #cell-action="{ row }">
            <ActivityActionBadge :action="row.action" :label="text.actionLabel(row)" />
          </template>
          <template #cell-item="{ row }">
            <p class="font-semibold text-slate-900">{{ text.recordName(row) }}</p>
            <p class="text-xs text-slate-500">{{ text.recordNote(row) }}</p>
          </template>
          <template #cell-summary="{ row }"><ActivitySummary :entry="row" :text="text" /></template>
          <template #cell-open="{ row }">
            <BaseIconButton
              icon="eye"
              icon-class="size-4.5"
              :label="t('activity.view')"
              :name="`${text.actionLabel(row)}, ${text.recordName(row)}`"
              data-testid="activity-view"
              @click="selected = row"
            />
          </template>
        </BaseTable>
      </div>

      <BasePagination
        class="shrink-0"
        :page="pager.page.value"
        :total-pages="pager.totalPages.value"
        :total="pager.total.value"
        :limit="pager.limit.value"
        :disabled="loading"
        @update:page="pager.goTo"
        @update:limit="pager.setLimit"
      />
    </section>

    <ActivityDetailsDrawer v-model:entry="selected" :text="text" />
  </div>
</template>
