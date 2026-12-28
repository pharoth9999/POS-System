<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseImageDropzone from '@/components/base/BaseImageDropzone.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import type { CreateProductRequest, Product } from '@/types'
import { maxLength, moneyString, required, validate } from '@/utils/validators'

type CatalogOption = { id: string; label: string }
/** A new file to upload, `null` to remove the current image, `undefined` to leave it. */
export type ImageChange = File | null | undefined

/** What the backend accepts (POST /products/:id/image). */
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const IMAGE_MAX_BYTES = 2 * 1024 * 1024

const props = defineProps<{
  product: Product | null
  categories: CatalogOption[]
  units: CatalogOption[]
  saving: boolean
  error: string
}>()
const emit = defineEmits<{
  save: [body: CreateProductRequest, image: ImageChange]
  cancel: []
  /** "+ Add category" / "+ Add unit" in a dropdown: the parent creates it, then calls choose(). */
  add: [kind: 'categories' | 'units']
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
  note: props.product?.note ?? '',
})
const submitted = ref(false)
const values = computed(() => ({
  ...form.value,
  code: form.value.code.trim(),
  nameKm: form.value.nameKm.trim(),
  nameEn: form.value.nameEn.trim(),
  buyPrice: form.value.buyPrice.trim(),
  sellPrice: form.value.sellPrice.trim(),
  note: form.value.note.trim(),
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

const image = ref<ImageChange>(undefined)
const imageError = ref('')
const previewUrl = ref<string | null>(null)
/** What the box shows: the chosen file, nothing after "remove", else the current image. */
const shownImage = computed(() =>
  image.value === undefined ? (props.product?.thumbnailUrl ?? null) : previewUrl.value,
)

function setPreview(file: File | null) {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = file ? URL.createObjectURL(file) : null
}
onBeforeUnmount(() => setPreview(null))

function pickImage(file: File) {
  if (!IMAGE_TYPES.includes(file.type)) {
    imageError.value = 'products.image.wrongType'
    return
  }
  if (file.size > IMAGE_MAX_BYTES) {
    imageError.value = 'products.image.tooLarge'
    return
  }
  imageError.value = ''
  image.value = file
  setPreview(file)
}

function removeImage() {
  imageError.value = ''
  // A saved image is deleted on save; with none, this just drops the file chosen here.
  image.value = props.product?.thumbnailUrl ? null : undefined
  setPreview(null)
}

/** Selects a category or unit the parent just created from the "+ Add …" row. */
function choose(field: 'categoryId' | 'unitId', id: string) {
  form.value[field] = id
}
defineExpose({ choose })

function fieldError(field: keyof typeof errors.value) {
  const key = errors.value[field]
  return submitted.value && key ? t(key) : null
}

function submit() {
  submitted.value = true
  if (props.saving || Object.values(errors.value).some(Boolean)) return
  const { nameEn, note, ...body } = values.value
  emit(
    'save',
    {
      ...body,
      ...(nameEn ? { nameEn } : {}),
      ...(note || props.product?.note ? { note } : {}),
    },
    image.value,
  )
}
</script>

<template>
  <!-- Laid out for the right-hand drawer (like Add user): the buttons stick to the bottom. -->
  <form class="flex min-h-full flex-col" novalidate @submit.prevent="submit">
    <div class="space-y-4 pb-6">
      <BaseImageDropzone
        name="image"
        :preview-url="shownImage"
        :hint="t('products.image.hint')"
        :accept="IMAGE_TYPES.join(',')"
        :disabled="saving"
        :error="imageError ? t(imageError) : undefined"
        @pick="pickImage"
        @remove="removeImage"
      />
      <BaseInput
        v-model="form.code"
        name="code"
        :placeholder="t('products.placeholder.sku')"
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
          :placeholder="t('products.placeholder.nameKm')"
          :label="t('catalog.nameKm')"
          :error="fieldError('nameKm')"
          :disabled="saving"
          maxlength="200"
          required
        />
        <BaseInput
          v-model="form.nameEn"
          name="nameEn"
          :placeholder="t('products.placeholder.nameEn')"
          :label="t('catalog.nameEn')" optional
          :hint="product?.nameEn ? t('catalog.keepEnglishName') : undefined"
          :error="fieldError('nameEn')"
          :disabled="saving"
          maxlength="200"
        />
        <BaseSelect
          v-model="form.categoryId"
          name="categoryId"
          :label="t('products.category')"
          :add-label="t('catalog.categories.add')"
          @add="emit('add', 'categories')"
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
          :add-label="t('catalog.units.add')"
          @add="emit('add', 'units')"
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
          :placeholder="t('products.placeholder.price')"
          :label="t('products.costUsd')"
          :error="fieldError('buyPrice')"
          :disabled="saving"
          inputmode="decimal"
          grouped
          maxlength="17"
          required
        />
        <BaseInput
          v-model="form.sellPrice"
          name="sellPrice"
          :placeholder="t('products.placeholder.price')"
          :label="t('products.sellPriceUsd')"
          :error="fieldError('sellPrice')"
          :disabled="saving"
          inputmode="decimal"
          grouped
          maxlength="17"
          required
        />
      </div>
      <BaseInput
        v-model="form.note"
        name="note"
        :label="t('products.note')" optional
        :placeholder="t('products.notePlaceholder')"
        :disabled="saving"
        maxlength="500"
      />
      <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
    </div>
    <div
      class="sticky -bottom-4 -mx-5 -mb-4 mt-auto flex justify-end gap-2 border-t border-slate-200 bg-white px-5 py-4"
    >
      <BaseButton variant="secondary" :disabled="saving" @click="emit('cancel')">
        {{ t('common.cancel') }}
      </BaseButton>
      <BaseButton type="submit" :loading="saving">{{ t('common.save') }}</BaseButton>
    </div>
  </form>
</template>
