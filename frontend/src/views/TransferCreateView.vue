<script setup lang="ts">
import OptionalMark from '@/components/base/OptionalMark.vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import CategoryPicker, { type CategoryPickerOption } from '@/components/catalog/CategoryPicker.vue'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { categoryService } from '@/services/categoryService'
import { locationService } from '@/services/locationService'
import { stockService } from '@/services/stockService'
import { transferService } from '@/services/transferService'
import { useAuthStore } from '@/stores/authStore'
import type { Category, Location, Role, StockLevel } from '@/types'
import {
  addQuantity,
  formatQuantity,
  isQuantity,
  quantityGreaterThan,
  quantityLessThan,
  sumQuantities,
} from '@/utils/quantity'
import { routesFor } from '@/utils/transferRules'

/**
 * Request stock (held at the sender until sent or cancelled) or, for the admin, send without
 * a request (`?mode=send`). Left: the sender's products with their *available* stock (on hand −
 * held for other requests). Right: the chosen lines. The backend checks the same limits (409).
 */
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToast()

interface Line {
  level: StockLevel
  quantity: string
}

const role = computed<Role>(() => auth.user?.role ?? 'CASHIER')
const mode = computed<'request' | 'sendDirect'>(() =>
  route.query.mode === 'send' && role.value === 'ADMIN' ? 'sendDirect' : 'request',
)
const listRoute = computed(() => ({
  name: route.name === 'posTransferNew' ? 'posTransfers' : 'transfers',
}))

const locations = ref<Location[]>([])
const categories = ref<Category[]>([])
const levels = ref<StockLevel[]>([])
const routeIndex = ref(0)
const search = ref('')
/** '' = all categories. */
const categoryId = ref('')
const lines = ref<Line[]>([])
const note = ref('')
const loading = ref(false)
const saving = ref(false)
const showErrors = ref(false)
const pageError = ref('')
const formError = ref('')
let loadSequence = 0

const routes = computed(() => routesFor(role.value, mode.value))
/** BaseSelect works with strings; the route is its index in `routes`. */
const routeValue = computed({
  get: () => String(routeIndex.value),
  set: (value: string) => (routeIndex.value = Number(value)),
})
const byCode = computed(() => new Map(locations.value.map((l) => [l.code, l])))
const from = computed(() => byCode.value.get(routes.value[routeIndex.value]?.from ?? 'WH_A'))
const to = computed(() => byCode.value.get(routes.value[routeIndex.value]?.to ?? 'WH_B'))

/** Products a transfer can take: active, with a stock row at the sender. */
const products = computed(() => levels.value.filter((level) => level.product.isActive))
const searched = computed(() => {
  const term = search.value.trim().toLowerCase()
  if (!term) return products.value
  return products.value.filter(({ product }) =>
    [product.nameKm, product.nameEn ?? '', product.code].some((text) =>
      text.toLowerCase().includes(term),
    ),
  )
})
const visible = computed(() =>
  categoryId.value
    ? searched.value.filter((level) => level.product.categoryId === categoryId.value)
    : searched.value,
)
/** Category picker rows with counts for the current search; empty categories are hidden. */
const categoryOptions = computed<CategoryPickerOption[]>(() => {
  const counts = new Map<string, number>()
  for (const level of searched.value)
    counts.set(level.product.categoryId, (counts.get(level.product.categoryId) ?? 0) + 1)
  return [
    { id: '', label: t('products.allCategories'), count: searched.value.length },
    ...categories.value
      .filter((category) => counts.has(category.id))
      .map((category) => ({
        id: category.id,
        label: category.nameKm,
        searchText: `${category.nameKm} ${category.nameEn ?? ''}`,
        count: counts.get(category.id)!,
      })),
  ]
})

const lineByProduct = computed(
  () => new Map(lines.value.map((line) => [line.level.productId, line])),
)
const totalUnits = computed(() =>
  sumQuantities(
    lines.value.filter((line) => isQuantity(line.quantity)).map((line) => line.quantity.trim()),
  ),
)

function lineError(line: Line): string | null {
  if (!isQuantity(line.quantity)) return t('transfers.create.invalidQuantity')
  if (quantityGreaterThan(line.quantity.trim(), line.level.available))
    return t('transfers.create.overAvailable', {
      location: from.value?.name ?? '',
      available: formatQuantity(line.level.available),
    })
  return null
}

async function loadStock() {
  if (!from.value) return
  const current = ++loadSequence
  loading.value = true
  pageError.value = ''
  try {
    const result = await stockService.allLevels(from.value.id)
    if (current !== loadSequence) return
    levels.value = result
    // Keep chosen lines, with the fresh available amounts.
    const fresh = new Map(result.map((level) => [level.productId, level]))
    lines.value = lines.value.flatMap((line) => {
      const level = fresh.get(line.level.productId)
      return level ? [{ ...line, level }] : []
    })
  } catch (error: unknown) {
    if (current !== loadSequence) return
    pageError.value = t(toApiError(error).isNetworkError ? 'errors.network' : 'errors.unexpected')
  } finally {
    if (current === loadSequence) loading.value = false
  }
}

onMounted(async () => {
  try {
    const [locationList, categoryPage] = await Promise.all([
      locationService.list(),
      categoryService.list({ limit: 100 }),
    ])
    locations.value = locationList
    categories.value = categoryPage.items
  } catch (error: unknown) {
    pageError.value = t(toApiError(error).isNetworkError ? 'errors.network' : 'errors.unexpected')
    return
  }
  await loadStock()
})

watch(routeIndex, () => {
  lines.value = []
  categoryId.value = ''
  showErrors.value = false
  formError.value = ''
  void loadStock()
})

const canAdd = (level: StockLevel) => quantityGreaterThan(level.available, '0')

function add(level: StockLevel) {
  const line = lineByProduct.value.get(level.productId)
  if (line) {
    if (isQuantity(line.quantity) && !quantityLessThan(line.quantity.trim(), level.available))
      return
    step(line, '1')
  } else if (canAdd(level)) {
    lines.value.push({
      level,
      quantity: quantityLessThan(level.available, '1') ? formatQuantity(level.available) : '1',
    })
  }
}

function step(line: Line, by: '1' | '-1') {
  const current = isQuantity(line.quantity, { allowZero: true }) ? line.quantity.trim() : '0'
  const next = addQuantity(current, by)
  if (quantityGreaterThan(next, line.level.available)) return
  if (!quantityGreaterThan(next, '0')) return
  line.quantity = next
}

function remove(productId: string) {
  lines.value = lines.value.filter((line) => line.level.productId !== productId)
}

const confirmOpen = ref(false)

/** Checks the form, then asks for confirmation; nothing is sent until the user confirms. */
function submit() {
  showErrors.value = true
  formError.value = ''
  if (!from.value || !to.value) return
  if (!lines.value.length) {
    formError.value = t('transfers.create.noLines')
    return
  }
  if (lines.value.some((line) => lineError(line))) return
  confirmOpen.value = true
}

async function send() {
  if (!from.value || !to.value || saving.value) return
  saving.value = true
  try {
    const body = {
      fromLocationId: from.value.id,
      toLocationId: to.value.id,
      ...(note.value.trim() ? { note: note.value.trim() } : {}),
      lines: lines.value.map((line) => ({
        productId: line.level.productId,
        quantity: line.quantity.trim(),
      })),
    }
    if (mode.value === 'request') await transferService.request(body)
    else await transferService.sendDirect(body)
    toast.success(
      t(mode.value === 'request' ? 'transfers.toast.requested' : 'transfers.toast.sent'),
    )
    await router.push({
      ...listRoute.value,
      // A request ships at once too, so both land in In transit for the receiver to confirm.
      query: { status: 'IN_TRANSIT' },
    })
  } catch (error: unknown) {
    const apiError = toApiError(error)
    if (apiError.status === 409) {
      formError.value = t('transfers.errors.notEnough')
      await loadStock()
    } else if (apiError.status === 403) formError.value = t('transfers.errors.forbidden')
    else if (apiError.status === 400) formError.value = t('transfers.errors.invalid')
    else formError.value = t(apiError.isNetworkError ? 'errors.network' : 'errors.unexpected')
  } finally {
    saving.value = false
    confirmOpen.value = false
  }
}
</script>

<template>
  <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start">
    <!-- Products at the sender -->
    <section class="min-w-0 space-y-5">
      <div>
        <RouterLink
          :to="listRoute"
          class="inline-flex min-h-9 items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
        >
          <span aria-hidden="true">←</span> {{ t('transfers.create.back') }}
        </RouterLink>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">
          {{
            t(mode === 'request' ? 'transfers.create.titleRequest' : 'transfers.create.titleSend')
          }}
        </h1>
      </div>

      <!-- Where the products below come from; follows the route chosen on the right. -->
      <p v-if="from" class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
        <BaseIcon name="stock" class="size-4 text-slate-400" />
        <i18n-t keypath="transfers.create.productsAt" tag="span">
          <template #location>
            <strong class="font-semibold text-slate-900">{{ from.name }}</strong>
          </template>
        </i18n-t>
        <span class="text-slate-400">· {{ t('transfers.create.availableHint') }}</span>
      </p>

      <div class="flex flex-wrap items-center gap-2">
        <BaseSearchInput
          v-model="search"
          :label="t('transfers.create.searchPlaceholder')"
          class="min-w-48 flex-1"
        />
        <CategoryPicker v-model="categoryId" :options="categoryOptions" class="ml-auto" />
      </div>

      <p v-if="pageError" role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {{ pageError }}
        <button type="button" class="ml-2 font-semibold underline" @click="loadStock">
          {{ t('common.retry') }}
        </button>
      </p>
      <p v-else-if="loading" class="py-10 text-center text-slate-500">{{ t('common.loading') }}</p>
      <p v-else-if="!visible.length" class="py-10 text-center text-slate-500">
        {{ t('transfers.create.noProducts') }}
      </p>

      <ul v-else class="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3">
        <li v-for="level in visible" :key="level.productId">
          <button
            type="button"
            class="flex h-full w-full flex-col rounded-xl border bg-white p-2.5 text-left shadow-xs transition hover:border-brand-300 hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
            :class="
              lineByProduct.has(level.productId)
                ? 'border-brand-500 ring-2 ring-brand-100'
                : 'border-slate-200'
            "
            :disabled="!canAdd(level)"
            :aria-label="t('transfers.create.addProduct', { name: level.product.nameKm })"
            @click="add(level)"
          >
            <span
              class="relative mb-2 grid aspect-square place-items-center overflow-hidden rounded-lg bg-slate-50"
            >
              <img
                v-if="level.product.thumbnailUrl"
                :src="level.product.thumbnailUrl"
                alt=""
                loading="lazy"
                class="absolute inset-0 size-full object-contain"
              />
              <BaseIcon v-else name="stock" class="size-8 text-slate-300" />
            </span>
            <span class="line-clamp-2 text-sm font-semibold leading-relaxed text-slate-900">{{
              level.product.nameKm
            }}</span>
            <span class="truncate text-xs font-medium text-slate-600" data-testid="card-code">{{
              level.product.code
            }}</span>
            <span class="mt-0.5 text-xs text-slate-500">
              {{
                canAdd(level)
                  ? t('transfers.create.stock', { qty: formatQuantity(level.available) })
                  : t('transfers.create.outOfStock')
              }}
            </span>
          </button>
        </li>
      </ul>
    </section>

    <!-- The transfer being built -->
    <aside
      class="min-w-0 flex flex-col gap-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)]"
    >
      <!-- The route: a dropdown when there's a choice (admin), plain text otherwise (cashier). -->
      <BaseSelect
        v-if="routes.length > 1"
        v-model="routeValue"
        :label="t('transfers.create.route')"
        hide-label
      >
        <option v-for="(option, index) in routes" :key="option.from" :value="String(index)">
          {{
            t('transfers.create.routeOption', {
              from: byCode.get(option.from)?.name ?? option.from,
              to: byCode.get(option.to)?.name ?? option.to,
            })
          }}
        </option>
      </BaseSelect>
      <div
        v-else
        class="flex items-center gap-3 rounded-lg border border-slate-200 px-4 py-3 text-sm"
      >
        <span class="text-slate-500">{{ t('transfers.create.from') }}</span>
        <span class="font-medium text-slate-900">{{ from?.name }}</span>
        <span class="text-slate-400" aria-hidden="true">→</span>
        <span class="text-slate-500">{{ t('transfers.create.to') }}</span>
        <span class="font-medium text-slate-900">{{ to?.name }}</span>
      </div>

      <div class="flex items-center gap-3">
        <h2 class="font-semibold text-slate-900">{{ t('transfers.create.products') }}</h2>
        <span
          class="grid min-w-7 place-items-center rounded-md bg-brand-50 px-2 text-sm font-semibold text-brand-700"
        >
          {{ lines.length }}
        </span>
        <div class="flex-1" />
        <BaseButton
          v-if="lines.length"
          size="sm"
          variant="ghost"
          class="!text-red-600"
          @click="lines = []"
        >
          <BaseIcon name="x-mark" class="size-4" />
          {{ t('transfers.create.clearAll') }}
        </BaseButton>
      </div>

      <ul class="-mr-2 min-h-24 flex-1 space-y-3 overflow-y-auto pr-2">
        <li
          v-if="!lines.length"
          class="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500"
        >
          {{ t('transfers.create.emptyLines') }}
        </li>
        <li
          v-for="line in lines"
          :key="line.level.productId"
          class="flex gap-3 rounded-xl border border-slate-200 p-3"
        >
          <span
            class="relative hidden size-16 shrink-0 sm:grid place-items-center overflow-hidden rounded-lg bg-slate-50"
          >
            <img
              v-if="line.level.product.thumbnailUrl"
              :src="line.level.product.thumbnailUrl"
              alt=""
              class="absolute inset-0 size-full object-contain"
            />
            <BaseIcon v-else name="stock" class="size-7 text-slate-300" />
          </span>
          <div class="min-w-0 flex-1">
            <p class="truncate font-semibold text-slate-900">{{ line.level.product.nameKm }}</p>
            <p class="truncate text-xs text-slate-500" data-testid="line-code">
              {{ line.level.product.code }}
            </p>
            <div class="mt-2 flex items-center gap-2">
              <div class="inline-flex overflow-hidden rounded-lg border border-slate-300">
                <button
                  type="button"
                  class="grid size-11 place-items-center text-lg hover:bg-slate-50 disabled:opacity-40"
                  :aria-label="t('transfers.create.decrease', { name: line.level.product.nameKm })"
                  :disabled="
                    !isQuantity(line.quantity) || !quantityGreaterThan(line.quantity.trim(), '1')
                  "
                  @click="step(line, '-1')"
                >
                  −
                </button>
                <input
                  v-model="line.quantity"
                  inputmode="decimal"
                  class="w-16 border-x border-slate-300 text-center tabular-nums outline-none focus:bg-brand-50"
                  :aria-label="
                    t('transfers.create.quantityOf', { name: line.level.product.nameKm })
                  "
                  :aria-invalid="showErrors && lineError(line) ? true : undefined"
                />
                <button
                  type="button"
                  class="grid size-11 place-items-center text-lg hover:bg-slate-50 disabled:opacity-40"
                  :aria-label="t('transfers.create.increase', { name: line.level.product.nameKm })"
                  :disabled="
                    isQuantity(line.quantity) &&
                    !quantityLessThan(line.quantity.trim(), line.level.available)
                  "
                  @click="step(line, '1')"
                >
                  +
                </button>
              </div>
            </div>
            <p
              v-if="(showErrors || line.quantity) && lineError(line)"
              class="mt-1 text-sm text-red-600"
            >
              {{ lineError(line) }}
            </p>
          </div>
          <button
            type="button"
            class="grid size-11 shrink-0 place-items-center rounded-lg text-red-600 hover:bg-red-50"
            :aria-label="t('transfers.create.remove', { name: line.level.product.nameKm })"
            @click="remove(line.level.productId)"
          >
            <BaseIcon name="x-mark" class="size-5" />
          </button>
        </li>
      </ul>

      <label class="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
        <span>{{ t('transfers.create.note') }} <OptionalMark /></span>
        <textarea
          v-model="note"
          rows="3"
          maxlength="500"
          class="rounded-lg border border-slate-300 px-3 py-2 text-base font-normal leading-relaxed outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          :placeholder="t('transfers.create.notePlaceholder')"
        />
      </label>

      <div class="space-y-3 border-t border-slate-100 pt-4">
        <p class="rounded-lg bg-slate-50 px-3 py-2.5 text-center text-sm text-slate-700">
          {{
            t('transfers.create.summary', {
              lines: lines.length,
              units: formatQuantity(totalUnits),
            })
          }}
        </p>
        <p
          v-if="formError"
          role="alert"
          class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {{ formError }}
        </p>
        <BaseButton block :loading="saving" @click="submit">
          {{
            t(mode === 'request' ? 'transfers.create.submitRequest' : 'transfers.create.submitSend')
          }}
        </BaseButton>
      </div>
    </aside>

    <BaseModal
      v-model:open="confirmOpen"
      :title="
        t(
          mode === 'request'
            ? 'transfers.create.confirmRequestTitle'
            : 'transfers.create.confirmSendTitle',
        )
      "
      :close-on-backdrop="!saving"
    >
      <div class="space-y-4">
        <p class="font-semibold text-slate-900">
          {{ t('transfers.routeLabel', { from: from?.name ?? '', to: to?.name ?? '' }) }}
        </p>
        <ul class="divide-y divide-slate-100 rounded-lg border border-slate-200">
          <li
            v-for="line in lines"
            :key="line.level.productId"
            class="flex items-center justify-between gap-3 px-4 py-2.5"
          >
            <span
              class="min-w-0 truncate text-slate-800 font-semibold"
              data-testid="confirm-line-name"
            >
              <span class="font-medium">{{ line.level.product.nameKm }}</span> •
              {{ line.level.product.code }}
            </span>
            <span class="shrink-0 font-semibold tabular-nums text-slate-900"
              >× {{ formatQuantity(line.quantity.trim()) }}</span
            >
          </li>
        </ul>
        <p class="text-sm text-slate-700">
          {{
            t('transfers.create.summary', {
              lines: lines.length,
              units: formatQuantity(totalUnits),
            })
          }}
        </p>
        <p v-if="note.trim()" class="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
          {{ note.trim() }}
        </p>
        <p class="text-sm leading-relaxed text-slate-600">
          {{
            t(
              mode === 'request'
                ? 'transfers.create.confirmRequestBody'
                : 'transfers.create.confirmSendBody',
              { from: from?.name ?? '', to: to?.name ?? '' },
            )
          }}
        </p>
      </div>
      <template #footer>
        <BaseButton variant="secondary" :disabled="saving" @click="confirmOpen = false">
          {{ t('transfers.confirm.back') }}
        </BaseButton>
        <BaseButton :loading="saving" @click="send">
          {{
            t(mode === 'request' ? 'transfers.create.submitRequest' : 'transfers.create.submitSend')
          }}
        </BaseButton>
      </template>
    </BaseModal>
  </div>
</template>
