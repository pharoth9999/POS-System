<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { userService } from '@/services/userService'
import { useSettingsStore } from '@/stores/settingsStore'
import {
  AUDIT_AREAS,
  type ActivityDirection,
  type AuditArea,
  type AuditEntry,
  type TableColumn,
  type User,
  type UserActivityQuery,
} from '@/types'
import {
  AUDIT_TONE_CLASS,
  type AuditPeriod,
  type FieldChange,
  actionTone,
  auditSummary,
  auditValue,
  fieldChanges,
  humanize,
  periodStart,
} from '@/utils/audit'
import { formatDate } from '@/utils/formatDate'
import { formatMoney } from '@/utils/formatMoney'
import { transferCode } from '@/utils/transferRules'

/**
 * One user's page (Users → a name): the account at the top, then two tabs of audit entries,
 * newest first: Activity (what this user did) and Account history (what was done to the account).
 * Paged and filtered by the backend (GET /users/:id, GET /users/:id/activity). Read-only.
 */
type Row = AuditEntry & { record?: never; summary?: never; open?: never }

const { t, te } = useI18n()
const route = useRoute()
const toast = useToast()
const settings = useSettingsStore()
const pager = usePagination({ limit: 20 })

const user = ref<User | null>(null)
const userLoading = ref(false)
const errorKey = ref('')
let userRequest = 0

const tab = ref<ActivityDirection>('by')
const period = ref<AuditPeriod>('')
const area = ref<'' | AuditArea>('')
const rows = ref<Row[]>([])
const loading = ref(false)
let request = 0

const selected = ref<Row | null>(null)
const drawerOpen = computed({
  get: () => selected.value !== null,
  set: (open: boolean) => {
    if (!open) selected.value = null
  },
})

const userId = computed(() => String(route.params.id ?? ''))
const TABS: { key: ActivityDirection; label: string }[] = [
  { key: 'by', label: 'userActivity.tabActivity' },
  { key: 'on', label: 'userActivity.tabAccount' },
]
const PERIODS: { value: AuditPeriod; label: string }[] = [
  { value: '', label: 'userActivity.periodAll' },
  { value: 'today', label: 'userActivity.periodToday' },
  { value: '7d', label: 'userActivity.period7d' },
  { value: '30d', label: 'userActivity.period30d' },
]

const query = computed<UserActivityQuery>(() => {
  const from = periodStart(period.value)
  return {
    page: pager.page.value,
    limit: pager.limit.value,
    direction: tab.value,
    ...(tab.value === 'by' && area.value ? { area: area.value } : {}),
    ...(from ? { from } : {}),
  }
})
const filtered = computed(() => Boolean(period.value || (tab.value === 'by' && area.value)))

const columns = computed<TableColumn<Row>[]>(() => [
  { key: 'createdAt', label: t('userActivity.when') },
  { key: 'action', label: t('userActivity.action') },
  ...(tab.value === 'by' ? [{ key: 'record' as const, label: t('userActivity.record') }] : []),
  { key: 'summary', label: t('userActivity.details') },
  ...(tab.value === 'on' ? [{ key: 'actor' as const, label: t('userActivity.by') }] : []),
  { key: 'open', label: '', align: 'right' },
])

const dateTime = (value: string) => formatDate(value, 'datetime', settings.intlLocale)
function translated(key: string, fallback: string) {
  return te(key) ? t(key) : humanize(fallback)
}
const actionLabel = (action: string) => translated(`userActivity.actions.${action}`, action)
const entityLabel = (entity: string) => translated(`userActivity.entities.${entity}`, entity)
const fieldLabel = (key: string) => translated(`userActivity.fields.${key}`, key)
const toneClass = (action: string) => AUDIT_TONE_CLASS[actionTone(action)]

/** The record's readable name: the target's name (English when shown in English), then its code. */
function recordName(row: Row): string | null {
  if (row.entity === 'transfer' && row.entityId) return transferCode(row.entityId)
  const target = row.target
  if (target) {
    const name = settings.locale === 'en' ? target.nameEn || target.name : target.name
    if (name) return name
    if (target.code) return target.code
  }
  return row.entityId && row.entity !== 'auth' ? `#${row.entityId}` : null
}
function recordCode(row: Row): string | null {
  const name = recordName(row)
  const code = row.target?.code ?? null
  return code && code !== name ? code : null
}
function recordLink(row: Row) {
  if (!row.entityId) return null
  if (row.entity === 'member') return { name: 'memberDetail', params: { id: row.entityId } }
  if (row.entity === 'user' && row.entityId !== userId.value)
    return { name: 'userDetail', params: { id: row.entityId } }
  return null
}

function showValue(key: string, value: unknown, record: Record<string, unknown> | null): string {
  const shown = auditValue(key, value, record)
  switch (shown.kind) {
    case 'empty':
      return '—'
    case 'boolean':
      return t(shown.value ? 'userActivity.yes' : 'userActivity.no')
    case 'items':
      return t('userActivity.items', shown.count)
    case 'money':
      return formatMoney(shown.value, { locale: settings.intlLocale, currency: shown.currency })
    case 'date':
      return dateTime(shown.value)
    case 'role':
      return te(`roles.${shown.value}`) ? t(`roles.${shown.value}`) : shown.value
    case 'text':
      return shown.value
  }
}
const beforeValue = (row: Row, change: FieldChange) => showValue(change.key, change.before, row.before)
const afterValue = (row: Row, change: FieldChange) => showValue(change.key, change.after, row.after)

/** Each row's summary, worked out once per load. */
const summaries = computed(() => new Map(rows.value.map((row) => [row.id, auditSummary(row)])))
function changeSummary(row: Row) {
  const summary = summaries.value.get(row.id)
  return summary?.kind === 'changes' ? summary : null
}
function itemCount(row: Row) {
  const summary = summaries.value.get(row.id)
  return summary?.kind === 'items' ? summary.count : null
}

const fieldColumns = computed<TableColumn<FieldChange>[]>(() => {
  const entry = selected.value
  const both = Boolean(entry?.before && entry?.after)
  return [
    { key: 'key', label: t('userActivity.field') },
    ...(entry?.before ? [{ key: 'before' as const, label: t(both ? 'userActivity.before' : 'userActivity.value') }] : []),
    ...(entry?.after ? [{ key: 'after' as const, label: t(both ? 'userActivity.after' : 'userActivity.value') }] : []),
  ]
})

const selectedChanges = computed(() => (selected.value ? fieldChanges(selected.value) : []))

async function loadUser() {
  const id = userId.value
  if (!id) return
  const current = ++userRequest
  userLoading.value = true
  errorKey.value = ''
  try {
    const result = await userService.get(id)
    if (current === userRequest) user.value = result
  } catch (error: unknown) {
    if (current !== userRequest) return
    user.value = null
    const { status, isNetworkError } = toApiError(error)
    errorKey.value = status === 404 ? 'userActivity.notFound' : isNetworkError ? 'errors.network' : 'errors.unexpected'
  } finally {
    if (current === userRequest) userLoading.value = false
  }
}

async function load() {
  const id = userId.value
  if (!id) return
  const current = ++request
  loading.value = true
  try {
    const result = await userService.activity(id, query.value)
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
    toast.error(t(toApiError(error).isNetworkError ? 'errors.network' : 'userActivity.loadError'))
  } finally {
    if (current === request) loading.value = false
  }
}

watch([tab, period, area], pager.resetToFirstPage, { flush: 'sync' })
watch(
  userId,
  () => {
    tab.value = 'by'
    period.value = ''
    area.value = ''
    selected.value = null
    void loadUser()
  },
  { immediate: true },
)
watch([userId, query], () => void load(), { immediate: true })
</script>

<template>
  <section class="flex min-h-[36rem] flex-col gap-4 h-page">
    <div class="shrink-0">
      <RouterLink
        :to="{ name: 'users' }"
        class="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      >
        <BaseIcon name="chevron-left" class="size-4" />
        {{ t('userActivity.back') }}
      </RouterLink>
    </div>

    <div
      v-if="errorKey"
      role="alert"
      class="flex shrink-0 flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700"
    >
      <span>{{ t(errorKey) }}</span>
      <BaseButton variant="secondary" @click="loadUser">{{ t('common.retry') }}</BaseButton>
    </div>

    <div
      v-else-if="userLoading && !user"
      class="shrink-0 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500"
    >
      {{ t('common.loading') }}
    </div>

    <template v-else-if="user">
      <div class="shrink-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="user-header">
        <div class="flex flex-wrap items-center gap-4">
          <span class="grid size-12 shrink-0 place-items-center rounded-full bg-brand-50">
            <BaseIcon name="profile" class="size-6 text-ink" />
          </span>
          <div class="min-w-0 flex-1 space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="text-2xl font-bold text-slate-900">{{ user.fullName }}</h1>
              <span class="inline-flex min-h-7 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-black">
                {{ t(`roles.${user.role}`) }}
              </span>
              <span
                class="inline-flex min-h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium"
                :class="user.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'"
              >
                <span class="size-1.5 rounded-full" :class="user.isActive ? 'bg-emerald-500' : 'bg-slate-400'" />
                {{ t(user.isActive ? 'users.active' : 'users.inactive') }}
              </span>
            </div>
            <p class="text-sm text-slate-500">
              <span class="font-mono">@{{ user.username }}</span>
              <span> • </span>
              <span>{{ t('users.lastLoginColumn') }}: {{ user.lastLoginAt ? dateTime(user.lastLoginAt) : t('users.neverLoggedIn') }}</span>
              <span> • </span>
              <span>{{ t('userActivity.createdAt') }}: {{ formatDate(user.createdAt, 'date', settings.intlLocale) }}</span>
            </p>
          </div>
        </div>
      </div>

      <div class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div role="tablist" :aria-label="t('userActivity.tabsLabel')" class="flex shrink-0 gap-1 border-b border-slate-200 px-3">
          <button
            v-for="item in TABS"
            :key="item.key"
            type="button"
            role="tab"
            :aria-selected="tab === item.key"
            :data-tab="item.key"
            class="-mb-px min-h-11 border-b-2 px-4 text-sm font-semibold"
            :class="tab === item.key ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'"
            @click="tab = item.key"
          >
            {{ t(item.label) }}
          </button>
        </div>

        <div class="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-100 p-3">
          <p class="text-sm text-slate-500" data-testid="activity-count">{{ t('userActivity.count', pager.total.value) }}</p>
          <div class="hidden flex-1 sm:block" />
          <BaseSelect v-model="period" :label="t('userActivity.period')" hide-label class="sm:!w-44">
            <option v-for="item in PERIODS" :key="item.value" :value="item.value">{{ t(item.label) }}</option>
          </BaseSelect>
          <BaseSelect
            v-if="tab === 'by'"
            v-model="area"
            :label="t('userActivity.area')"
            hide-label
            class="sm:!w-48"
           
          >
            <option value="">{{ t('userActivity.allAreas') }}</option>
            <option v-for="item in AUDIT_AREAS" :key="item" :value="item">{{ t(`userActivity.areas.${item}`) }}</option>
          </BaseSelect>
        </div>

        <BaseTable
          :columns="columns"
          :rows="rows"
          :loading="loading"
          row-key="id"
          flush
          fill
          :empty-text="filtered ? t('userActivity.emptyFiltered') : t(tab === 'by' ? 'userActivity.emptyActivity' : 'userActivity.emptyAccount')"
        >
          <template #cell-createdAt="{ row }">
            <span class="whitespace-nowrap text-slate-600">{{ dateTime(row.createdAt) }}</span>
          </template>
          <template #cell-action="{ row }">
            <span
              class="inline-flex min-h-7 items-center whitespace-nowrap rounded-full px-3 text-xs font-medium"
              :class="toneClass(row.action)"
              data-testid="activity-action"
            >
              {{ actionLabel(row.action) }}
            </span>
          </template>
          <template #cell-record="{ row }">
            <p class="text-xs text-slate-500">{{ entityLabel(row.entity) }}</p>
            <RouterLink v-if="recordLink(row) && recordName(row)" :to="recordLink(row)!" class="font-medium text-brand-700 hover:underline">
              {{ recordName(row) }}
            </RouterLink>
            <p v-else-if="recordName(row)" class="font-medium text-slate-900">{{ recordName(row) }}</p>
            <p v-if="recordCode(row)" class="text-xs text-slate-500">{{ recordCode(row) }}</p>
          </template>
          <template #cell-summary="{ row }">
            <div v-if="changeSummary(row)" class="space-y-0.5 text-sm" data-testid="activity-summary">
              <p v-for="change in changeSummary(row)!.changes" :key="change.key" class="text-slate-700">
                <span class="text-slate-500">{{ fieldLabel(change.key) }}:</span>
                {{ beforeValue(row, change) }} → <span class="font-medium text-slate-900">{{ afterValue(row, change) }}</span>
              </p>
              <p v-if="changeSummary(row)!.more > 0" class="text-xs text-slate-500">
                {{ t('userActivity.moreChanges', { count: changeSummary(row)!.more }) }}
              </p>
            </div>
            <span v-else-if="itemCount(row) !== null" class="text-sm text-slate-700" data-testid="activity-summary">
              {{ t('userActivity.productCount', itemCount(row)!) }}
            </span>
            <span v-else class="text-slate-400">—</span>
          </template>
          <template #cell-actor="{ row }">
            <span class="text-slate-700">{{ row.actor?.fullName ?? t('userActivity.system') }}</span>
          </template>
          <template #cell-open="{ row }">
            <BaseButton
              variant="ghost"
              size="sm"
              class="!px-2"
              :aria-label="t('userActivity.viewFor', { action: actionLabel(row.action), date: dateTime(row.createdAt) })"
              :title="t('userActivity.view')"
              data-testid="activity-open"
              @click="selected = row"
            >
              <BaseIcon name="chevron-right" class="size-5 text-slate-500" />
            </BaseButton>
          </template>
        </BaseTable>

        <BasePagination
          class="shrink-0 border-t border-slate-100"
          :page="pager.page.value"
          :total-pages="pager.totalPages.value"
          :total="pager.total.value"
          :limit="pager.limit.value"
          :disabled="loading"
          @update:page="pager.goTo"
          @update:limit="pager.setLimit"
        />
      </div>
    </template>

    <BaseModal
      v-model:open="drawerOpen"
      placement="right"
      :title="selected ? actionLabel(selected.action) : ''"
    >
      <template v-if="selected" #title-extra>
        <span class="inline-flex min-h-7 items-center rounded-full px-3 text-xs font-medium" :class="toneClass(selected.action)">
          {{ entityLabel(selected.entity) }}
        </span>
      </template>

      <div v-if="selected" class="space-y-4" data-testid="activity-detail">
        <dl class="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
          <div>
            <dt class="text-slate-500">{{ t('userActivity.when') }}</dt>
            <dd class="font-medium text-slate-900">{{ dateTime(selected.createdAt) }}</dd>
          </div>
          <div>
            <dt class="text-slate-500">{{ t('userActivity.by') }}</dt>
            <dd class="font-medium text-slate-900">{{ selected.actor?.fullName ?? t('userActivity.system') }}</dd>
          </div>
          <div v-if="recordName(selected)" class="col-span-2">
            <dt class="text-slate-500">{{ entityLabel(selected.entity) }}</dt>
            <dd class="font-medium text-slate-900">
              {{ recordName(selected) }}
              <span v-if="recordCode(selected)" class="text-slate-500">· {{ recordCode(selected) }}</span>
            </dd>
          </div>
        </dl>

        <BaseTable
          v-if="selectedChanges.length"
          :columns="fieldColumns"
          :rows="selectedChanges"
          row-key="key"
          :row-class="(change) => (change.changed ? 'bg-amber-50 hover:bg-amber-100' : undefined)"
          data-testid="activity-fields"
        >
          <template #cell-key="{ row: change }">
            <span class="text-slate-500">{{ fieldLabel(change.key) }}</span>
          </template>
          <template #cell-before="{ row: change }">
            <span class="break-all text-slate-700">{{ beforeValue(selected, change) }}</span>
          </template>
          <template #cell-after="{ row: change }">
            <span class="break-all font-medium text-slate-900" :data-changed="change.changed || undefined">{{ afterValue(selected, change) }}</span>
          </template>
        </BaseTable>
        <p v-else class="text-sm text-slate-500">{{ t('userActivity.noFields') }}</p>
      </div>

      <template #footer>
        <BaseButton variant="secondary" @click="drawerOpen = false">{{ t('common.close') }}</BaseButton>
      </template>
    </BaseModal>
  </section>
</template>
