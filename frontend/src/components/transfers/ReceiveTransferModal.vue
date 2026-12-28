<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import { toApiError } from '@/services/api'
import { transferService } from '@/services/transferService'
import { useSettingsStore } from '@/stores/settingsStore'
import {
  NOTE_REQUIRED_REASONS,
  ShortageReason,
  type ReceiveLineRequest,
  type Transfer,
  type TransferLine,
} from '@/types'
import {
  formatQuantity,
  isQuantity,
  quantityGreaterThan,
  quantityLessThan,
  unitLabel,
} from '@/utils/quantity'

/**
 * The receiver confirms what arrived in good condition. Less than sent is a shortage:
 * it needs a reason, and DAMAGED / OTHER also need a note. Same rules as the backend.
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
const settings = useSettingsStore()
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

function isShort(row: Row): boolean {
  return (
    isQuantity(row.qtyReceived, { allowZero: true }) &&
    quantityLessThan(row.qtyReceived.trim(), row.line.qtySent ?? '0')
  )
}

function quantityError(row: Row): string | null {
  if (!isQuantity(row.qtyReceived, { allowZero: true }))
    return t('transfers.receive.invalidQuantity')
  if (quantityGreaterThan(row.qtyReceived.trim(), row.line.qtySent ?? '0'))
    return t('transfers.receive.moreThanSent', { sent: formatQuantity(row.line.qtySent) })
  return null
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

const shortCount = computed(() => rows.value.filter(isShort).length)
const valid = computed(() =>
  rows.value.every((row) => !quantityError(row) && !reasonError(row) && !noteError(row)),
)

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
      open.value = false
      emit('conflict')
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
    :title="t('transfers.receive.title', { id: transfer?.id ?? '' })"
    size="lg"
    :close-on-backdrop="false"
  >
    <div class="transfer-receive-content space-y-4">
      <p class="text-sm text-slate-600">{{ t('transfers.receive.hint') }}</p>
      <ul class="space-y-3">
        <li
          v-for="row in rows"
          :key="row.line.id"
          class="space-y-3 rounded-lg border p-3"
          :class="isShort(row) ? 'border-red-200 bg-red-50/40' : 'border-slate-200'"
        >
          <div class="flex flex-wrap items-start gap-3">
            <div class="min-w-0 basis-full break-words sm:basis-40 flex-1">
              <p class="text-slate-800 font-semibold" data-testid="receive-line-name">
                <span class="font-medium">{{ row.line.product.nameKm }}</span> •
                {{ row.line.product.code }}
              </p>
              <p class="text-sm text-slate-500" data-testid="receive-line-sent">
                {{ t('transfers.columns.sent') }} {{ formatQuantity(row.line.qtySent) }}
                {{ unitLabel(row.line.product.unit, settings.locale) }}
              </p>
            </div>
            <div class="w-full sm:w-40">
              <BaseInput
                v-model="row.qtyReceived"
                inputmode="decimal"
                :label="t('transfers.columns.received')"
                required
                :error="showErrors || row.qtyReceived ? quantityError(row) : null"
              />
            </div>
          </div>
          <div v-if="isShort(row)" class="grid grid-cols-1 gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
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
              :placeholder="t('transfers.receive.notePlaceholder')"
              :error="showErrors ? noteError(row) : null"
            />
          </div>
        </li>
      </ul>
      <p v-if="shortCount" class="text-sm font-medium text-red-700">
        {{ t('transfers.receive.shortSummary', shortCount) }}
      </p>
      <p v-if="formError" role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {{ formError }}
      </p>
    </div>
    <template #footer="{ close }">
      <BaseButton variant="secondary" @click="close">{{ t('common.cancel') }}</BaseButton>
      <BaseButton :loading="saving" @click="submit">{{ t('transfers.receive.submit') }}</BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped>
.transfer-receive-content :deep(input) {
  min-width: 0;
  width: 100%;
}
</style>
