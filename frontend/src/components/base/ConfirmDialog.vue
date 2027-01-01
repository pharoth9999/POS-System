<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseModal from '@/components/base/BaseModal.vue'

/**
 * A small "are you sure?" window: a message, Cancel and one action. The parent does the work on
 * `confirm` and closes it; while `loading` it can't be closed. Other BaseModal props pass through,
 * e.g. `:close-on-backdrop="false"`.
 */
const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{
  /** All texts are already translated. */
  title: string
  /** The question; or use the default slot. */
  message?: string
  confirmLabel: string
  /** Default: Cancel. */
  cancelLabel?: string
  variant?: 'primary' | 'danger'
  loading?: boolean
}>()
const emit = defineEmits<{ confirm: [] }>()
defineSlots<{
  default?: () => unknown
  /** Replaces the action button, e.g. "Deactivate instead". */
  action?: () => unknown
}>()
const { t } = useI18n()

function close(next = false) {
  if (!next && !props.loading) open.value = false
}
</script>

<template>
  <BaseModal :open="open" :title="title" size="sm" @update:open="close">
    <slot>
      <p class="text-sm text-slate-600">{{ message }}</p>
    </slot>
    <template #footer>
      <BaseButton variant="secondary" :disabled="loading" @click="close()">
        {{ cancelLabel ?? t('common.cancel') }}
      </BaseButton>
      <slot name="action">
        <BaseButton
          :variant="variant ?? 'primary'"
          :loading="loading"
          data-testid="confirm-action"
          @click="emit('confirm')"
        >
          {{ confirmLabel }}
        </BaseButton>
      </slot>
    </template>
  </BaseModal>
</template>
