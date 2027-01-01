<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseInput from '@/components/base/BaseInput.vue'

/** The add / edit form for a supplier: checks the fields and emits the trimmed values. */
export interface SupplierValues {
  code: string
  name: string
}

const props = defineProps<{
  /** The supplier being edited, or null to add one. */
  entry?: Partial<SupplierValues> | null
  saving: boolean
  /** A translation key, e.g. 'suppliers.duplicate'. */
  error?: string
}>()
const emit = defineEmits<{ save: [values: SupplierValues]; cancel: [] }>()
const { t } = useI18n()

const CODE_MAX = 50
const NAME_MAX = 200
const form = ref({ code: props.entry?.code ?? '', name: props.entry?.name ?? '' })
const invalid = ref(false)
const shownError = computed(() => (invalid.value ? 'suppliers.invalid' : props.error))

function submit() {
  const code = form.value.code.trim()
  const name = form.value.name.trim()
  invalid.value = !code || !name || code.length > CODE_MAX || name.length > NAME_MAX
  if (!invalid.value && !props.saving) emit('save', { code, name })
}
</script>

<template>
  <form class="space-y-4" data-testid="supplier-form" @submit.prevent="submit">
    <BaseInput
      v-model="form.code"
      :label="t('suppliers.code')"
      :placeholder="t('suppliers.codePlaceholder')"
      :maxlength="CODE_MAX"
      :disabled="saving"
      required
    />
    <BaseInput
      v-model="form.name"
      :label="t('suppliers.name')"
      :placeholder="t('suppliers.namePlaceholder')"
      :maxlength="NAME_MAX"
      :disabled="saving"
      required
    />
    <p v-if="shownError" role="alert" class="text-sm text-red-700">{{ t(shownError) }}</p>
    <div class="flex justify-end gap-2">
      <BaseButton variant="secondary" :disabled="saving" @click="emit('cancel')">{{
        t('common.cancel')
      }}</BaseButton>
      <BaseButton type="submit" :loading="saving">{{ t('common.save') }}</BaseButton>
    </div>
  </form>
</template>
