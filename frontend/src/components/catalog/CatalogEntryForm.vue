<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import type { Category, Unit } from '@/types'

/**
 * The add / edit form for a category or unit, shared by the Categories and Units pages and the
 * "Add category / unit" shortcut in the product form. It checks the fields and emits the
 * trimmed values; the parent calls the service.
 */
export interface CatalogEntryValues {
  nameKm: string
  nameEn?: string
  /** Units only. */
  abbreviation?: string
}

const props = defineProps<{
  kind: 'categories' | 'units'
  /** The entry being edited, or null to add one. */
  entry?: (Category | Unit) | null
  saving: boolean
  /** A translation key, e.g. 'catalog.duplicate'. */
  error?: string
}>()
const emit = defineEmits<{ save: [values: CatalogEntryValues]; cancel: [] }>()
const { t } = useI18n()

const isUnit = computed(() => props.kind === 'units')
const nameLimit = computed(() => (isUnit.value ? 50 : 100))
const editAbbreviation = computed(() =>
  props.entry && 'abbreviation' in props.entry ? props.entry.abbreviation : null,
)
const form = ref({
  nameKm: props.entry?.nameKm ?? '',
  nameEn: props.entry?.nameEn ?? '',
  abbreviation: editAbbreviation.value ?? '',
})
const invalid = ref(false)

function submit() {
  const nameKm = form.value.nameKm.trim()
  const nameEn = form.value.nameEn.trim()
  const abbreviation = form.value.abbreviation.trim()
  invalid.value =
    !nameKm ||
    nameKm.length > nameLimit.value ||
    nameEn.length > nameLimit.value ||
    (isUnit.value && ((!abbreviation && !props.entry) || abbreviation.length > 16))
  if (invalid.value || props.saving) return
  emit('save', {
    nameKm,
    ...(nameEn ? { nameEn } : {}),
    ...(isUnit.value && abbreviation ? { abbreviation } : {}),
  })
}

const shownError = computed(() => (invalid.value ? 'catalog.invalid' : props.error))
</script>

<template>
  <form class="space-y-4" @submit.prevent="submit">
    <BaseInput
      v-model="form.nameKm"
      :label="t('catalog.nameKm')"
      :placeholder="t(isUnit ? 'catalog.placeholder.unitKm' : 'catalog.placeholder.categoryKm')"
      :maxlength="nameLimit"
      :disabled="saving"
      required
    />
    <BaseInput
      v-model="form.nameEn"
      :label="t('catalog.nameEn')"
      :placeholder="t(isUnit ? 'catalog.placeholder.unitEn' : 'catalog.placeholder.categoryEn')"
      :hint="entry?.nameEn ? t('catalog.keepEnglishName') : undefined"
      :maxlength="nameLimit"
      :disabled="saving"
    />
    <BaseInput
      v-if="isUnit"
      v-model="form.abbreviation"
      :label="t('catalog.abbreviation')"
      :placeholder="t('catalog.placeholder.abbreviation')"
      :hint="editAbbreviation ? t('catalog.keepAbbreviation') : undefined"
      maxlength="16"
      :required="!entry"
      :disabled="saving"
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
