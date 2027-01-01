<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import UnitQuantityInput from '@/components/base/UnitQuantityInput.vue'
import RequiredMark from '@/components/base/RequiredMark.vue'
import { toApiError } from '@/services/api'
import { useTransferDetail } from '@/composables/useTransferDetail'
import { transferService } from '@/services/transferService'
import {
  NOTE_REQUIRED_REASONS,
  ShortageReason,
  type ReceiveLineRequest,
  type TableColumn,
  type Transfer,
  type TransferLine,
} from '@/types'
import {
  addQuantity,
  formatQuantity,
  isQuantity,
  quantityGreaterThan,
  quantityLessThan,
  sumQuantities,
} from '@/utils/quantity'
import { lineOver, transferCode } from '@/utils/transferRules'

/**
 * The receiver confirms what arrived in good condition. Less than sent is a shortage:
 * it needs a reason, and OTHER also needs a note. More than sent is allowed with a warning: the
 * extra also leaves the sender. Same rules as the backend.
 * Products and their received amounts on the left; totals, shortages, extras and confirm on the right.
 */
const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{ transfer: Transfer | null }>()
const emit = defineEmits<{ saved: [transfer: Transfer]; conflict: [] }>()

interface Row {
  line: TransferLine
  qtyReceived: string
  reason: ShortageReason | ''
  note: string
}

const { t } = useI18n()
const { amount } = useTransferDetail()
const rows = ref<Row[]>([])
const saving = ref(false)
const formError = ref('')
const showErrors = ref(false)
const REASONS = Object.values(ShortageReason)

watch(open, (isOpen) => {
  if (!isOpen || !props.transfer) return
  rows.value = props.transfer.lines.map((line) => ({
    line,
    qtyReceived: formatQuantity(line.qtySent),
    reason: '',
    note: '',
  }))
  formError.value = ''
  showErrors.value = false
})

const readable = (row: Row) => isQuantity(row.qtyReceived, { allowZero: true })

function isShort(row: Row): boolean {
  return readable(row) && quantityLessThan(row.qtyReceived.trim(), row.line.qtySent ?? '0')
}

function quantityError(row: Row): string | null {
  return readable(row) ? null : t('transfers.receive.invalidQuantity')
}

function reasonError(row: Row): string | null {
  return isShort(row) && !row.reason ? t('transfers.receive.reasonRequired') : null
}

function noteError(row: Row): string | null {
  return isShort(row) &&
    row.reason &&
    NOTE_REQUIRED_REASONS.includes(row.reason) &&
    !row.note.trim()
    ? t('transfers.receive.noteRequired')
    : null
}

const shortRows = computed(() => rows.value.filter(isShort))

/** How many more than sent: usually a typing mistake, else the sender miscounted. */
const extra = (row: Row) =>
  readable(row)
    ? formatQuantity(lineOver({ ...row.line, qtyReceived: row.qtyReceived.trim() }))
    : '0'
const isOver = (row: Row) => quantityGreaterThan(extra(row), '0')
const overRows = computed(() => rows.value.filter(isOver))

/** What didn't arrive on a short line. */
const missing = (row: Row) =>
  formatQuantity(addQuantity(row.line.qtySent ?? '0', `-${row.qtyReceived.trim()}`))

/** − and +: one less (down to 0) or one more. */
const canLower = (row: Row) => readable(row) && quantityGreaterThan(row.qtyReceived.trim(), '0')
function step(row: Row, by: '1' | '-1') {
  row.qtyReceived = formatQuantity(addQuantity(row.qtyReceived.trim(), by))
}

const totals = computed(() => ({
  received: formatQuantity(
    sumQuantities(rows.value.filter(readable).map((row) => row.qtyReceived.trim())),
  ),
  total: formatQuantity(sumQuantities(rows.value.map((row) => row.line.qtySent ?? '0'))),
}))

type TableRow = Row & { id: string }
const tableRows = computed<TableRow[]>(() =>
  rows.value.map((row) => Object.assign(row, { id: row.line.id })),
)
const columns = computed<TableColumn<TableRow>[]>(() => [
  { key: 'line', label: t('transfers.columns.product') },
  { key: 'id', label: t('transfers.columns.sent'), align: 'right' },
  { key: 'qtyReceived', label: t('transfers.columns.received'), align: 'center', width: props.transfer?.lines.some((line) => line.miniPerUnit) ? '14rem' : '11rem' },
])
const valid = computed(() =>
  rows.value.every((row) => !quantityError(row) && !reasonError(row) && !noteError(row)),
)

async function stillInTransit(id: string): Promise<boolean> {
  try {
    return (await transferService.get(id)).status === 'IN_TRANSIT'
  } catch {
    return false
  }
}

async function submit() {
  showErrors.value = true
  formError.value = ''
  if (!props.transfer || !valid.value) return
  saving.value = true
  try {
    const lines: ReceiveLineRequest[] = rows.value.map((row) => ({
      productId: row.line.productId,
      qtyReceived: row.qtyReceived.trim(),
      ...(isShort(row) && row.reason ? { reason: row.reason } : {}),
      ...(isShort(row) && row.note.trim() ? { receiveNote: row.note.trim() } : {}),
    }))
    const transfer = await transferService.receive(props.transfer.id, { lines })
    open.value = false
    emit('saved', transfer)
  } catch (error: unknown) {
    const apiError = toApiError(error)
    if (apiError.status === 409) {
      // Still on its way: the sender doesn't have the extra. Otherwise someone else received it.
      if (overRows.value.length && (await stillInTransit(props.transfer.id)))
        formError.value = t('transfers.receive.extraNotAvailable', {
          from: props.transfer.fromLocation.name,
        })
      else {
        open.value = false
        emit('conflict')
      }
    } else if (apiError.status === 403) formError.value = t('transfers.errors.forbidden')
    else if (apiError.status === 400) formError.value = t('transfers.errors.invalid')
    else formError.value = t(apiError.isNetworkError ? 'errors.network' : 'errors.unexpected')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <BaseModal
    v-model:open="open"
    :title="transfer ? t('transfers.receive.title', { code: transferCode(transfer) }) : ''"
    size="xl"
    :close-on-backdrop="false"
  >
    <!-- Cancels the modal's padding, so the line between the two columns runs edge to edge. -->
    <div class="-mx-5 -my-4 flex flex-col md:h-[min(36rem,calc(100dvh-7rem))] md:flex-row">
      <div class="flex min-w-0 flex-1 flex-col p-4 md:min-h-0">
        <BaseTable fill :columns="columns" :rows="tableRows" row-key="id" min-width="26rem">
          <template #header-qtyReceived>
            {{ t('transfers.columns.received') }} <RequiredMark />
          </template>
          <template #cell-line="{ row }">
            <div class="flex items-center gap-3">
              <span
                class="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-white"
              >
                <img
                  v-if="row.line.product.thumbnailUrl"
                  :src="row.line.product.thumbnailUrl"
                  alt=""
                  loading="lazy"
                  class="size-full object-contain"
                />
                <BaseIcon v-else name="photo" class="size-5 text-slate-300" />
              </span>
              <div class="min-w-0">
                <p class="font-semibold text-slate-900" data-testid="receive-line-name">
                  {{ row.line.product.nameKm }}
                </p>
                <p class="text-slate-500" data-testid="receive-line-code">
                  {{ row.line.product.code }}
                </p>
              </div>
            </div>
          </template>
          <template #cell-id="{ row }">
            <span data-testid="receive-line-sent">{{ amount(row.line, row.line.qtySent) }}</span>
          </template>
          <template #cell-qtyReceived="{ row }">
            <UnitQuantityInput
              v-if="row.line.miniPerUnit"
              v-model="row.qtyReceived"
              class="w-52"
              :product="{ ...row.line.product, miniPerUnit: row.line.miniPerUnit }"
              :label="`${t('transfers.columns.received')}: ${row.line.product.nameKm}`"
              :invalid="!!quantityError(row)"
            />
            <div
              v-else
              class="mx-auto flex w-32 items-center rounded-lg border bg-white"
              :class="quantityError(row) ? 'border-red-500' : 'border-slate-300'"
            >
              <button
                type="button"
                class="grid size-11 shrink-0 place-items-center text-xl text-brand-600 disabled:text-slate-300"
                :disabled="!canLower(row)"
                :aria-label="t('transfers.receive.less', { name: row.line.product.nameKm })"
                @click="step(row, '-1')"
              >
                −
              </button>
              <input
                v-model="row.qtyReceived"
                inputmode="decimal"
                class="min-h-11 w-full min-w-0 text-center font-semibold tabular-nums outline-none focus:bg-brand-50"
                :class="{ 'text-red-700': isShort(row), 'text-amber-700': isOver(row) }"
                :aria-label="`${t('transfers.columns.received')}: ${row.line.product.nameKm}`"
                :aria-invalid="quantityError(row) ? true : undefined"
              />
              <button
                type="button"
                class="grid size-11 shrink-0 place-items-center text-xl text-brand-600 disabled:text-slate-300"
                :disabled="!readable(row)"
                :aria-label="t('transfers.receive.more', { name: row.line.product.nameKm })"
                @click="step(row, '1')"
              >
                +
              </button>
            </div>
            <p v-if="quantityError(row)" class="mt-1 text-center text-xs text-red-600">
              {{ quantityError(row) }}
            </p>
          </template>
        </BaseTable>
      </div>

      <div
        class="flex shrink-0 flex-col border-t border-slate-200 md:min-h-0 md:w-72 md:border-t-0 md:border-l"
      >
        <div class="space-y-4 p-4 md:min-h-0 md:flex-1 md:overflow-y-auto">
          <dl class="grid grid-cols-2 gap-3 rounded-lg bg-brand-50 p-3 text-sm">
            <div>
              <dt class="text-slate-500">{{ t('transfers.create.confirmFrom') }}</dt>
              <dd class="font-semibold">{{ transfer?.fromLocation.name }}</dd>
            </div>
            <div>
              <dt class="text-slate-500">{{ t('transfers.create.confirmTo') }}</dt>
              <dd class="font-semibold">{{ transfer?.toLocation.name }}</dd>
            </div>
          </dl>
          <div class="border-b-2 border-dotted border-slate-200 pb-4">
            <p class="text-sm text-slate-500">{{ t('transfers.receive.totalReceived') }}</p>
            <p class="text-2xl font-bold text-brand-600 tabular-nums" data-testid="receive-total">
              {{ t('transfers.receive.receivedOf', totals) }}
            </p>
          </div>
          <div v-if="shortRows.length" class="space-y-3">
            <h3 class="font-semibold">{{ t('transfers.receive.shortages') }}</h3>
            <div
              v-for="row in shortRows"
              :key="row.line.id"
              class="space-y-3 rounded-lg border border-red-200 bg-red-50/40 p-3"
              data-testid="receive-shortage"
            >
              <p class="flex items-start justify-between gap-2 text-sm">
                <span class="min-w-0 font-medium">{{ row.line.product.nameKm }}</span>
                <span class="shrink-0 font-semibold text-red-700">
                  {{ t('transfers.receive.short', { qty: amount(row.line, missing(row)) }) }}
                </span>
              </p>
              <BaseSelect
                :model-value="row.reason"
                :label="t('transfers.columns.reason')"
                :error="showErrors ? reasonError(row) : null"
                required
                @update:model-value="row.reason = $event as ShortageReason"
              >
                <option value="" disabled>{{ t('transfers.receive.reasonPlaceholder') }}</option>
                <option v-for="reason in REASONS" :key="reason" :value="reason">
                  {{ t(`transfers.reasons.${reason}`) }}
                </option>
              </BaseSelect>
              <BaseInput
                v-model="row.note"
                maxlength="500"
                :label="t('transfers.receive.noteLabel')"
                :required="!!row.reason && NOTE_REQUIRED_REASONS.includes(row.reason)"
                :optional="!row.reason || !NOTE_REQUIRED_REASONS.includes(row.reason)"
                :placeholder="t('transfers.receive.notePlaceholder')"
                :error="showErrors ? noteError(row) : null"
              />
            </div>
          </div>
          <div v-if="overRows.length" class="space-y-3">
            <h3 class="font-semibold">{{ t('transfers.receive.extras') }}</h3>
            <div
              class="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-sm"
              data-testid="receive-extra"
            >
              <p
                v-for="row in overRows"
                :key="row.line.id"
                class="flex items-start justify-between gap-2"
              >
                <span class="min-w-0 font-medium">{{ row.line.product.nameKm }}</span>
                <span class="shrink-0 font-semibold text-amber-700">
                  {{ t('transfers.receive.extra', { qty: amount(row.line, extra(row)) }) }}
                </span>
              </p>
              <p class="text-slate-600">
                {{ t('transfers.receive.extraHint', { from: transfer?.fromLocation.name }) }}
              </p>
            </div>
          </div>
        </div>
        <div class="flex shrink-0 flex-col gap-2 p-4 pt-2">
          <p
            v-if="formError"
            role="alert"
            class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {{ formError }}
          </p>
          <BaseButton block :loading="saving" @click="submit">
            {{ t('transfers.receive.submit') }}
          </BaseButton>
          <BaseButton block variant="secondary" @click="open = false">
            {{ t('common.cancel') }}
          </BaseButton>
        </div>
      </div>
    </div>
  </BaseModal>
</template>
