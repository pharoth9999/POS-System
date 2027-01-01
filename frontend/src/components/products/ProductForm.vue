<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseImageDropzone from '@/components/base/BaseImageDropzone.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import type { CreateProductRequest, Product, ProductStock } from '@/types'
import { formatMoney } from '@/utils/formatMoney'
import { miniUnitCost } from '@/utils/money'
import { maxLength, moneyString, required, validate } from '@/utils/validators'

type CatalogOption = { id: string; label: string }
/** A new file to upload, `null` to remove the current image, `undefined` to leave it. */
export type ImageChange = File | null | undefined

/** What the backend accepts (POST /products/:id/image). */
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const IMAGE_MAX_BYTES = 2 * 1024 * 1024

const props = defineProps<{
  /** With `usage` (a row of the Products page), a used product's mini unit size is locked. */
  product: Product | (Product & Partial<Pick<ProductStock, 'usage'>>) | null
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
const { t, locale } = useI18n()

const form = ref({
  code: props.product?.code ?? '',
  nameKm: props.product?.nameKm ?? '',
  nameEn: props.product?.nameEn ?? '',
  categoryId: props.product?.categoryId ?? '',
  unitId: props.product?.unitId ?? '',
  buyPrice: props.product?.buyPrice ?? '',
  sellPrice: props.product?.sellPrice ?? '',
  note: props.product?.note ?? '',
  hasMini: !!props.product?.miniPerUnit,
  miniUnitId: props.product?.miniUnitId ?? '',
  miniPerUnit: String(props.product?.miniPerUnit ?? ''),
  miniSellPrice: props.product?.miniSellPrice ?? '',
})
/** Something counts or sells it already, so its stock is counted in the unit it has now. */
const used = computed(() => {
  const product = props.product
  return !!product && 'usage' in product && !!product.usage
    ? Object.values(product.usage).some((count) => count > 0)
    : false
})
const miniLocked = computed(() => used.value && !!props.product?.miniPerUnit)
const optionLabel = (id: string) => props.units.find((unit) => unit.id === id)?.label ?? ''
/** "One Can costs $0.325", from the cost of a case. */
const miniCost = computed(() => {
  const { buyPrice, miniPerUnit } = values.value
  if (moneyString(buyPrice) || !/^[1-9]\d*$/.test(miniPerUnit) || !values.value.miniUnitId) return ''
  return t('products.mini.cost', {
    unit: optionLabel(values.value.miniUnitId),
    cost: formatMoney(miniUnitCost(buyPrice, miniPerUnit), {
      locale: locale.value === 'km' ? 'km-KH' : 'en-US',
      fine: true,
    }),
  })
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
  miniPerUnit: form.value.miniPerUnit.trim(),
  miniSellPrice: form.value.miniSellPrice.trim(),
}))
const errors = computed(() => ({
  code: validate(values.value.code, required, maxLength(50)),
  nameKm: validate(values.value.nameKm, required, maxLength(200)),
  nameEn: validate(values.value.nameEn, maxLength(200)),
  categoryId: required(values.value.categoryId),
  unitId: required(values.value.unitId),
  buyPrice: validate(values.value.buyPrice, required, moneyString),
  sellPrice: validate(values.value.sellPrice, required, moneyString),
  ...(values.value.hasMini
    ? {
        miniUnitId:
          required(values.value.miniUnitId) ||
          (values.value.miniUnitId === values.value.unitId ? 'products.mini.sameUnit' : null),
        miniPerUnit:
          required(values.value.miniPerUnit) ||
          (/^\d{1,6}$/.test(values.value.miniPerUnit) &&
          Number(values.value.miniPerUnit) >= 2 &&
          Number(values.value.miniPerUnit) <= 100_000
            ? null
            : 'products.mini.perUnitInvalid'),
        miniSellPrice: validate(values.value.miniSellPrice, required, moneyString),
      }
    : { miniUnitId: null, miniPerUnit: null, miniSellPrice: null }),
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
  form.value[field === 'unitId' && addingMiniUnit ? 'miniUnitId' : field] = id
}
/** Which unit dropdown opened "+ Add unit". */
let addingMiniUnit = false
function addUnit(mini: boolean) {
  addingMiniUnit = mini
  emit('add', 'units')
}
defineExpose({ choose })

function fieldError(field: keyof typeof errors.value) {
  const key = errors.value[field]
  return submitted.value && key ? t(key) : null
}

function submit() {
  submitted.value = true
  if (props.saving || Object.values(errors.value).some(Boolean)) return
  const { nameEn, note, hasMini, miniUnitId, miniPerUnit, miniSellPrice, ...body } = values.value
  emit(
    'save',
    {
      ...body,
      ...(nameEn ? { nameEn } : {}),
      ...(hasMini
        ? { mini: { unitId: miniUnitId, perUnit: Number(miniPerUnit), sellPrice: miniSellPrice } }
        : props.product?.miniPerUnit
          ? { mini: null }
          : {}),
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
          @add="addUnit(false)"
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
      <!-- The smaller unit it is also sold in: a can from the case, at its own price. -->
      <fieldset class="rounded-lg border border-slate-200 p-3" data-testid="mini-unit">
        <label class="flex min-h-11 items-start gap-3">
          <input
            v-model="form.hasMini"
            type="checkbox"
            class="mt-1 size-4 shrink-0"
            :disabled="saving || miniLocked"
            data-testid="has-mini"
          />
          <span>
            <span class="block font-medium text-slate-900">{{ t('products.mini.toggle') }}</span>
            <span class="block text-sm text-slate-500">{{ t('products.mini.toggleHint') }}</span>
          </span>
        </label>
        <div v-if="form.hasMini" class="mt-3 grid gap-4 sm:grid-cols-2">
          <BaseSelect
            v-model="form.miniUnitId"
            name="miniUnitId"
            :label="t('products.mini.unit')"
            :add-label="t('catalog.units.add')"
            :error="fieldError('miniUnitId')"
            :disabled="saving"
            required
            @add="addUnit(true)"
          >
            <option value="" disabled>{{ t('products.chooseUnit') }}</option>
            <option v-for="option in units" :key="option.id" :value="option.id">
              {{ option.label }}
            </option>
          </BaseSelect>
          <BaseInput
            v-model="form.miniPerUnit"
            name="miniPerUnit"
            :label="
              form.unitId
                ? t('products.mini.perNamedUnit', { unit: optionLabel(form.unitId) })
                : t('products.mini.perUnit')
            "
            :placeholder="t('products.mini.perUnitPlaceholder')"
            :error="fieldError('miniPerUnit')"
            :disabled="saving || miniLocked"
            inputmode="numeric"
            maxlength="6"
            required
          />
          <BaseInput
            v-model="form.miniSellPrice"
            name="miniSellPrice"
            class="sm:col-span-2"
            :label="t('products.mini.sellPriceUsd')"
            :placeholder="t('products.placeholder.price')"
            :hint="miniCost"
            :error="fieldError('miniSellPrice')"
            :disabled="saving"
            inputmode="decimal"
            grouped
            maxlength="17"
            required
          />
          <p v-if="miniLocked" class="text-sm text-slate-500 sm:col-span-2">
            {{ t('products.mini.locked') }}
          </p>
          <p
            v-else-if="used"
            class="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 sm:col-span-2"
            data-testid="mini-recount"
          >
            {{ t('products.mini.recount') }}
          </p>
        </div>
      </fieldset>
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
