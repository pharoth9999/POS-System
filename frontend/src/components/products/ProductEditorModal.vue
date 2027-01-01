<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseModal from '@/components/base/BaseModal.vue'
import CatalogEntryForm, {
  type CatalogEntryValues,
} from '@/components/catalog/CatalogEntryForm.vue'
import ProductForm, { type ImageChange } from '@/components/products/ProductForm.vue'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { categoryService } from '@/services/categoryService'
import { productService } from '@/services/productService'
import { unitService } from '@/services/unitService'
import type { Category, CreateProductRequest, Product, Unit, UpdateProductRequest } from '@/types'
import { productErrorKey, productImageErrorKey } from '@/utils/productErrors'

/**
 * The Add / Edit product drawer: ProductForm, its "+ Add category / unit" quick add, and the
 * save (details first, then the image). Used by the Products page and by Stock in's
 * "+ Create product". The parent loads the categories and units; a quick add appends to them.
 */
const open = defineModel<boolean>('open', { required: true })
const categories = defineModel<Category[]>('categories', { required: true })
const units = defineModel<Unit[]>('units', { required: true })
const props = defineProps<{
  /** The product to edit; null to create one. */
  product: Product | null
}>()
const emit = defineEmits<{
  /** After a save; `created` is true for a new product. The drawer has closed. */
  saved: [product: Product, created: boolean]
}>()

const { t, locale } = useI18n()
const toast = useToast()
const saving = ref(false)
const formError = ref('')
const productForm = useTemplateRef<InstanceType<typeof ProductForm>>('productForm')
/** The "+ Add category / unit" modal over the product form. */
const quickAdd = ref<'categories' | 'units' | null>(null)
/** Kept after closing, so the title doesn't change during the closing animation. */
const quickAddKind = ref<'categories' | 'units'>('categories')
const quickAddSaving = ref(false)
const quickAddError = ref('')

watch(open, (isOpen) => {
  if (isOpen) formError.value = ''
})

function displayName(item: Pick<Product, 'nameKm' | 'nameEn'>) {
  return locale.value === 'en' ? item.nameEn || item.nameKm : item.nameKm
}

/** Active entries, plus the product's own one if it was deactivated since. */
function formOptions(
  items: Array<Category | Unit>,
  current?: Category | Unit,
  other?: Unit,
) {
  const available = items.filter(
    (item) => item.isActive || item.id === current?.id || item.id === other?.id,
  )
  if (current && !available.some((item) => item.id === current.id)) available.push(current)
  return available.map((item) => ({
    id: item.id,
    label: item.isActive
      ? displayName(item)
      : t('products.inactiveOption', { name: displayName(item) }),
  }))
}
const categoryOptions = computed(() => formOptions(categories.value, props.product?.category))
const unitOptions = computed(() => {
  const { unit, miniUnit } = props.product ?? {}
  // Keep a deactivated mini unit in the list too, as the main one.
  const all = miniUnit && !units.value.some((item) => item.id === miniUnit.id) ? [...units.value, miniUnit] : units.value
  return formOptions(all, unit, miniUnit ?? undefined)
})

function close(isOpen = false) {
  if (!isOpen && !saving.value) open.value = false
}

/**
 * Saves the details first, then the image. If only the image fails, the product is saved:
 * the drawer closes and a toast says the image wasn't.
 */
async function save(body: CreateProductRequest, image: ImageChange) {
  if (saving.value) return
  const current = props.product
  const changes: UpdateProductRequest = {}
  if (current) {
    for (const key of Object.keys(body) as (keyof CreateProductRequest)[]) {
      if (key !== 'mini' && body[key] !== current[key]) Object.assign(changes, { [key]: body[key] })
    }
    const { mini } = body
    if (
      mini === null ||
      (mini &&
        (mini.unitId !== current.miniUnitId ||
          mini.perUnit !== current.miniPerUnit ||
          mini.sellPrice !== current.miniSellPrice))
    )
      changes.mini = mini
    if (!Object.keys(changes).length && image === undefined) {
      close()
      return
    }
  }

  saving.value = true
  formError.value = ''
  let saved: Product
  try {
    if (!current) saved = await productService.create(body)
    else if (Object.keys(changes).length) saved = await productService.update(current.id, changes)
    else saved = current
  } catch (error: unknown) {
    formError.value = productErrorKey(error)
    saving.value = false
    return
  }

  try {
    if (image) await productService.uploadImage(saved.id, image)
    else if (image === null) await productService.removeImage(saved.id)
    toast.success(t(current ? 'products.updated' : 'products.created'))
  } catch (error: unknown) {
    toast.error(t('products.image.failed', { reason: t(productImageErrorKey(error)) }))
  } finally {
    saving.value = false
    open.value = false
  }
  emit('saved', saved, !current)
}

function openQuickAdd(kind: 'categories' | 'units') {
  quickAddError.value = ''
  quickAddKind.value = kind
  quickAdd.value = kind
}

function closeQuickAdd(isOpen = false) {
  if (!isOpen && !quickAddSaving.value) quickAdd.value = null
}

/** Creates the category or unit, adds it to the lists and selects it in the product form. */
async function saveQuickAdd(values: CatalogEntryValues) {
  const kind = quickAdd.value
  if (!kind || quickAddSaving.value) return
  quickAddSaving.value = true
  quickAddError.value = ''
  try {
    if (kind === 'categories') {
      const created = await categoryService.create(values)
      categories.value = [...categories.value, created]
      productForm.value?.choose('categoryId', created.id)
    } else {
      const created = await unitService.create(values)
      units.value = [...units.value, created]
      productForm.value?.choose('unitId', created.id)
    }
    quickAdd.value = null
    toast.success(t('catalog.created'))
  } catch (error: unknown) {
    const { status, isNetworkError } = toApiError(error)
    quickAddError.value =
      status === 409
        ? 'catalog.duplicate'
        : status === 400
          ? 'catalog.invalid'
          : isNetworkError
            ? 'errors.network'
            : 'errors.unexpected'
  } finally {
    quickAddSaving.value = false
  }
}
</script>

<template>
  <BaseModal
    :open="open"
    :title="t(product ? 'products.edit' : 'products.add')"
    placement="right"
    :close-on-backdrop="false"
    @update:open="close"
  >
    <ProductForm
      v-if="open"
      ref="productForm"
      :product="product"
      :categories="categoryOptions"
      :units="unitOptions"
      :saving="saving"
      :error="formError ? t(formError) : ''"
      @save="save"
      @cancel="close()"
      @add="openQuickAdd"
    />
  </BaseModal>

  <BaseModal
    :open="!!quickAdd"
    :title="t(`catalog.${quickAddKind}.add`)"
    :close-on-backdrop="false"
    @update:open="closeQuickAdd"
  >
    <CatalogEntryForm
      v-if="quickAdd"
      :kind="quickAdd"
      :saving="quickAddSaving"
      :error="quickAddError"
      @save="saveQuickAdd"
      @cancel="closeQuickAdd()"
    />
  </BaseModal>
</template>
