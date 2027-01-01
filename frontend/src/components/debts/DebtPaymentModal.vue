<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseModal from '@/components/base/BaseModal.vue'
import DebtPaymentForm from '@/components/debts/DebtPaymentForm.vue'
import DebtPaymentReceiptPrint from '@/components/receipt/DebtPaymentReceiptPrint.vue'
import { useExchangeRate } from '@/composables/useExchangeRate'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { debtService } from '@/services/debtService'
import { useAuthStore } from '@/stores/authStore'
import type { CreateDebtPaymentRequest, DebtPaymentResult, Member } from '@/types'
import { debtPaymentErrorKey } from '@/utils/debtPayment'
import { printReceipt } from '@/utils/print'

/**
 * The whole "Record debt payment" window (member list and member page): the form, saving it, and
 * printing its receipt. The default slot goes above the total (the list's member picker).
 */
const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{
  /** Who pays; null until one is picked. */
  member: Pick<Member, 'id' | 'name' | 'code' | 'debtBalance'> | null
}>()
const emit = defineEmits<{
  /** Saved: reload the page's data. */
  paid: []
  /** Refused or not sent: reload the member, the debt may have changed. */
  failed: []
}>()

const { t } = useI18n()
const auth = useAuthStore()
const toast = useToast()
const { rate, load: loadRate } = useExchangeRate()

const emptyForm = (): CreateDebtPaymentRequest => ({
  method: 'CASH',
  currency: 'USD',
  amount: '',
  note: '',
})
const form = ref(emptyForm())
const saving = ref(false)
const error = ref('')
/** The saved payment, kept for its printed receipt. */
const result = ref<DebtPaymentResult | null>(null)

watch(open, (isOpen) => {
  if (!isOpen) return
  form.value = emptyForm()
  error.value = ''
  void loadRate()
})

async function submit(print: boolean) {
  if (!props.member || saving.value) return
  saving.value = true
  error.value = ''
  try {
    result.value = await debtService.pay(props.member.id, {
      ...form.value,
      amount: String(form.value.amount).trim(),
      note: form.value.note?.trim() || undefined,
    })
    open.value = false
    toast.success(t('members.debtPaymentRecorded'))
    emit('paid')
  } catch (cause: unknown) {
    error.value = t(debtPaymentErrorKey(cause), { status: toApiError(cause).status ?? '' })
    emit('failed')
    return
  } finally {
    saving.value = false
  }
  if (!print) return
  await nextTick()
  try {
    await printReceipt('80mm')
  } catch {
    // The payment is saved; only its receipt didn't print.
  }
}
</script>

<template>
  <BaseModal v-model:open="open" :title="t('debts.payTitle')">
    <DebtPaymentForm
      v-model="form"
      :member="member"
      :rate="rate"
      :saving="saving"
      :error="error"
      @submit="submit"
    >
      <slot />
    </DebtPaymentForm>
  </BaseModal>
  <DebtPaymentReceiptPrint
    v-if="result"
    :result="result"
    :cashier="auth.user?.full_name ?? ''"
  />
</template>
