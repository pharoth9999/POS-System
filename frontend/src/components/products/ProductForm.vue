<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import type { CreateProductRequest, Product } from '@/types'
import { maxLength, moneyString, required, validate } from '@/utils/validators'

type CatalogOption = { id: string; label: string }

const props = defineProps<{
  product: Product | null
  categories: CatalogOption[]
  units: CatalogOption[]
  saving: boolean
  error: string
}>()
const emit = defineEmits<{
  save: [body: CreateProductRequest]
  cancel: []
}>()
const { t } = useI18n()

const form = ref({
  code: props.product?.code ?? '',
  nameKm: props.product?.nameKm ?? '',
  nameEn: props.product?.nameEn ?? '',
  categoryId: props.product?.categoryId ?? '',
  unitId: props.product?.unitId ?? '',
  buyPrice: props.product?.buyPrice ?? '',
  sellPrice: props.product?.sellPrice ?? '',
})
const submitted = ref(false)
const values = computed(() => ({
  ...form.value,
  code: form.value.code.trim(),
  nameKm: form.value.nameKm.trim(),
  nameEn: form.value.nameEn.trim(),
  buyPrice: form.value.buyPrice.trim(),
  sellPrice: form.value.sellPrice.trim(),
}))
const errors = computed(() => ({
  code: validate(values.value.code, required, maxLength(50)),
  nameKm: validate(values.value.nameKm, required, maxLength(200)),
  nameEn: validate(values.value.nameEn, maxLength(200)),
  categoryId: required(values.value.categoryId),
  unitId: required(values.value.unitId),
  buyPrice: validate(values.value.buyPrice, required, moneyString),
  sellPrice: validate(values.value.sellPrice, required, moneyString),
}))

function fieldError(field: keyof typeof form.value) {
  const key = errors.value[field]
  return submitted.value && key ? t(key) : null
}

function submit() {
  submitted.value = true
  if (props.saving || Object.values(errors.value).some(Boolean)) return
  const { nameEn, ...body } = values.value
  emit('save', { ...body, ...(nameEn ? { nameEn } : {}) })
}
</script>

<template>
  <form class="space-y-4" novalidate @submit.prevent="submit">
    <BaseInput
      v-model="form.code"
      name="code"
      :label="t('products.sku')"
      :error="fieldError('code')"
      :disabled="saving"
      maxlength="50"
      required
    />
    <div class="grid gap-4 sm:grid-cols-2">
      <BaseInput
        v-model="form.nameKm"
        name="nameKm"
        :label="t('catalog.nameKm')"
        :error="fieldError('nameKm')"
        :disabled="saving"
        maxlength="200"
        required
      />
      <BaseInput
        v-model="form.nameEn"
        name="nameEn"
        :label="t('catalog.nameEn')"
        :hint="product?.nameEn ? t('catalog.keepEnglishName') : undefined"
        :error="fieldError('nameEn')"
        :disabled="saving"
        maxlength="200"
      />
      <BaseSelect
        v-model="form.categoryId"
        name="categoryId"
        :label="t('products.category')"
        :error="fieldError('categoryId')"
        :disabled="saving"
        required
      >
        <option value="" disabled>{{ t('products.chooseCategory') }}</option>
        <option v-for="option in categories" :key="option.id" :value="option.id">
          {{ option.label }}
        </option>
      </BaseSelect>
      <BaseSelect
        v-model="form.unitId"
        name="unitId"
        :label="t('products.unit')"
        :error="fieldError('unitId')"
        :disabled="saving"
        required
      >
        <option value="" disabled>{{ t('products.chooseUnit') }}</option>
        <option v-for="option in units" :key="option.id" :value="option.id">
          {{ option.label }}
        </option>
      </BaseSelect>
      <BaseInput
        v-model="form.buyPrice"
        name="buyPrice"
        :label="t('products.costUsd')"
        :error="fieldError('buyPrice')"
        :disabled="saving"
        inputmode="decimal"
        maxlength="13"
        required
      />
      <BaseInput
        v-model="form.sellPrice"
        name="sellPrice"
        :label="t('products.sellPriceUsd')"
        :error="fieldError('sellPrice')"
        :disabled="saving"
        inputmode="decimal"
        maxlength="13"
        required
      />
    </div>
    <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
    <div class="flex justify-end gap-2">
      <BaseButton variant="secondary" :disabled="saving" @click="emit('cancel')">
        {{ t('common.cancel') }}
      </BaseButton>
      <BaseButton type="submit" :loading="saving">{{ t('common.save') }}</BaseButton>
    </div>
  </form>
</template>
