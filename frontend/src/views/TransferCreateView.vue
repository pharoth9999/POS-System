<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import ArrowText from '@/components/base/ArrowText.vue'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import LineItemRow from '@/components/base/LineItemRow.vue'
import UnitQuantityInput from '@/components/base/UnitQuantityInput.vue'
import BaseSkeleton from '@/components/base/BaseSkeleton.vue'
import SkeletonGroup from '@/components/base/SkeletonGroup.vue'
import CategoryPicker, { type CategoryPickerOption } from '@/components/catalog/CategoryPicker.vue'
import TransferLineList from '@/components/transfers/TransferLineList.vue'
import TransferSummary from '@/components/transfers/TransferSummary.vue'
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
  stockLabel,
  sumQuantities,
} from '@/utils/quantity'
import { routesFor } from '@/utils/transferRules'

/**
 * Request stock (held at the sender until sent or cancelled) or, for the admin, send without
 * a request (`?mode=send`). Left: the sender's products with their *available* stock (on hand −
 * held for other requests). Right: the chosen lines. The backend checks the same limits (409).
 *
 * Below `xl` they are two steps: the products with a truck button under them, then the chosen
 * lines (`?step=review`, so the phone's Back button returns to the products).
 */
const { t, locale } = useI18n()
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
/** True from the start: the page must not say "no products" while the locations load. */
const loading = ref(true)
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
/** Category picker rows; categories with nothing matching the current search are hidden. */
const categoryOptions = computed<CategoryPickerOption[]>(() => {
  const used = new Set(searched.value.map((level) => level.product.categoryId))
  return [
    { id: '', label: t('products.allCategories') },
    ...categories.value
      .filter((category) => used.has(category.id))
      .map((category) => ({
        id: category.id,
        label: category.nameKm,
        searchText: `${category.nameKm} ${category.nameEn ?? ''}`,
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

/** "3 Case + 21 Can" for a product with a mini unit, else the number. */
const stockOf = (level: StockLevel) => stockLabel(level.available, level.product, locale.value)

function lineError(line: Line): string | null {
  if (!isQuantity(line.quantity)) return t('transfers.create.invalidQuantity')
  if (quantityGreaterThan(line.quantity.trim(), line.level.available))
    return t('transfers.create.overAvailable', {
      location: from.value?.name ?? '',
      available: stockOf(line.level),
    })
  return null
}

async function loadStock() {
  if (!from.value) {
    loading.value = false
    return
  }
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
    loading.value = false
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

const oneUnit = (level: StockLevel) => String(level.product.miniPerUnit ?? 1)

function add(level: StockLevel) {
  const line = lineByProduct.value.get(level.productId)
  if (line) {
    // One more main unit (a case is 24 cans), or what is left.
    const current = isQuantity(line.quantity, { allowZero: true }) ? line.quantity.trim() : '0'
    const next = addQuantity(current, oneUnit(level))
    if (!quantityGreaterThan(next, level.available)) line.quantity = next
    else if (level.product.miniPerUnit && quantityLessThan(current, level.available))
      line.quantity = formatQuantity(level.available)
  } else if (canAdd(level)) {
    lines.value.push({
      level,
      quantity: quantityLessThan(level.available, oneUnit(level))
        ? formatQuantity(level.available)
        : oneUnit(level),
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

/** One less; taking the last one removes the product, as on the Sell screen. */
function decrease(line: Line) {
  if (isQuantity(line.quantity) && !quantityGreaterThan(line.quantity.trim(), '1'))
    remove(line.level.productId)
  else step(line, '-1')
}

/** The product card playing the Sell screen's "added" pop. */
const popping = ref<string | null>(null)
function onCardClick(level: StockLevel, event: MouseEvent) {
  add(level)
  // Tapped again before the pop ended: start it over.
  if (popping.value === level.productId)
    (event.currentTarget as HTMLElement).getAnimations?.().forEach((animation) => {
      animation.currentTime = 0
    })
  popping.value = level.productId
}

function remove(productId: string) {
  lines.value = lines.value.filter((line) => line.level.productId !== productId)
}

const reviewing = computed(() => route.query.step === 'review')
const openReview = () => router.push({ query: { ...route.query, step: 'review' } })
// Nothing to review (a reload, or the last line removed): back to the products.
watch(
  [reviewing, () => lines.value.length],
  ([onReview, count]) => {
    if (onReview && !count) void router.replace({ query: { ...route.query, step: undefined } })
  },
  { immediate: true },
)

/** The phone's route chooser; wider screens use the dropdown above the lines. */
const routeOpen = ref(false)
const routeLabel = (option: (typeof routes.value)[number]) =>
  t('transfers.create.routeOption', {
    from: byCode.value.get(option.from)?.name ?? option.from,
    to: byCode.value.get(option.to)?.name ?? option.to,
  })
function chooseRoute(index: number) {
  routeIndex.value = index
  routeOpen.value = false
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
    <!-- One screen high, so the product cards scroll on their own, as on the Sell screen. -->
    <section
      class="flex h-page min-h-[28rem] min-w-0 flex-col gap-5"
      :class="reviewing && 'max-xl:hidden'"
    >
      <RouterLink
        :to="listRoute"
        class="inline-flex min-h-9 self-start items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
      >
        <BaseIcon name="chevron-left" class="inline size-4 align-[-0.2em]" /> {{ t('transfers.create.back') }}
      </RouterLink>

      <!-- White panel for the heading and filters; the product cards sit on the page. -->
      <div class="space-y-4 rounded-xl bg-white p-4 shadow-xs sm:p-5">
        <div class="flex items-center justify-between gap-3">
          <h1 class="text-2xl font-bold tracking-tight text-slate-900">
            {{
              t(mode === 'request' ? 'transfers.create.titleRequest' : 'transfers.create.titleSend')
            }}
          </h1>
          <BaseButton
            v-if="routes.length > 1"
            class="shrink-0 xl:hidden"
            :aria-label="t('transfers.create.chooseRoute')"
            data-testid="route-button"
            @click="routeOpen = true"
          >
            <BaseIcon name="map-pin" class="size-5" />
          </BaseButton>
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
      </div>

      <p v-if="pageError" role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {{ pageError }}
        <button type="button" class="ml-2 font-semibold underline" @click="loadStock">
          {{ t('common.retry') }}
        </button>
      </p>
      <SkeletonGroup
        v-else-if="loading"
        class="-m-1 -mr-3 grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] content-start gap-3 overflow-hidden p-1 pr-3"
      >
        <div
          v-for="n in 12"
          :key="n"
          class="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm"
        >
          <BaseSkeleton class="mb-3 aspect-square w-full" />
          <BaseSkeleton class="h-4 w-4/5" />
          <BaseSkeleton class="mt-2 h-3 w-1/2" />
          <BaseSkeleton class="mt-2 h-3 w-2/3" />
        </div>
      </SkeletonGroup>
      <p v-else-if="!visible.length" class="py-10 text-center text-slate-500">
        {{ t('transfers.create.noProducts') }}
      </p>

      <!-- p-1 leaves room for the cards' rings inside the scrolling box. -->
      <ul
        v-else
        class="-m-1 -mr-3 grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] content-start gap-3 overflow-y-auto p-1 pr-3 xl:overscroll-contain"
      >
        <li v-for="level in visible" :key="level.productId">
          <button
            type="button"
            class="flex h-full w-full flex-col rounded-xl border bg-white p-2.5 text-left shadow-sm transition-[border-color,background-color,box-shadow] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 enabled:hover:border-brand-600 enabled:hover:bg-brand-50 enabled:hover:shadow-md enabled:hover:ring-2 enabled:hover:ring-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
            :class="[
              lineByProduct.has(level.productId)
                ? 'border-brand-600 shadow-lg ring-2 shadow-brand-600/40 ring-brand-600'
                : 'border-slate-200',
              popping === level.productId && 'motion-safe:animate-card-pop',
            ]"
            :disabled="!canAdd(level)"
            :aria-label="t('transfers.create.addProduct', { name: level.product.nameKm })"
            @click="onCardClick(level, $event)"
            @animationend.self="popping = null"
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
                  ? t('transfers.create.stock', { qty: stockOf(level) })
                  : t('transfers.create.outOfStock')
              }}
            </span>
          </button>
        </li>
      </ul>

      <BaseButton
        v-if="lines.length"
        block
        class="mt-auto shrink-0 xl:hidden"
        data-testid="truck-button"
        @click="openReview"
      >
        <BaseIcon name="transfer" class="size-5" />
        {{ t('transfers.create.inTruck', { count: lines.length }, lines.length) }}
      </BaseButton>
    </section>

    <!-- Outside the white box, as "Back to transfers" is on the products step. -->
    <button
      v-if="reviewing"
      type="button"
      class="-mb-3 inline-flex min-h-9 items-center gap-1 justify-self-start text-sm text-slate-500 hover:text-slate-800 xl:hidden"
      data-testid="back-to-products"
      @click="router.back()"
    >
      <BaseIcon name="chevron-left" class="size-4" /> {{ t('transfers.create.backToProducts') }}
    </button>

    <!-- The transfer being built -->
    <aside
      class="min-w-0 flex flex-col gap-5 rounded-xl bg-white p-4 shadow-xs sm:p-5 xl:h-page xl:min-h-[28rem]"
      :class="!reviewing && 'max-xl:hidden'"
    >
      <!-- The route: a dropdown when there's a choice (admin), plain text otherwise (cashier,
           and a phone, which chooses it on the products step). -->
      <div v-if="routes.length > 1" class="max-xl:hidden">
        <BaseSelect v-model="routeValue" :label="t('transfers.create.route')">
          <option v-for="(option, index) in routes" :key="option.from" :value="String(index)">
            {{ routeLabel(option) }}
          </option>
        </BaseSelect>
      </div>
      <div
        class="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-200 px-4 py-3 text-sm"
        :class="routes.length > 1 && 'xl:hidden'"
      >
        <span class="text-slate-500">{{ t('transfers.create.from') }}</span>
        <span class="font-medium text-slate-900">{{ from?.name }}</span>
        <BaseIcon
          name="arrow-right"
          class="size-3.5 text-slate-400"
          role="img"
          aria-label="→"
          aria-hidden="false"
        />
        <span class="text-slate-500">{{ t('transfers.create.to') }}</span>
        <span class="font-medium text-slate-900">{{ to?.name }}</span>
      </div>

      <div class="flex items-center gap-3">
        <h2 class="font-semibold text-slate-900">{{ t('transfers.create.products') }}</h2>
        <span
          class="grid min-w-7 place-items-center rounded-md px-2 text-md font-semibold text-brand-700"
        >
          {{ lines.length }}
        </span>
        <div class="flex-1" />
        <BaseButton
          v-if="lines.length"
          size="sm"
          variant="ghost"
          class="!text-red-600 hover:!bg-transparent"
          @click="lines = []"
        >
          {{ t('transfers.create.clearAll') }}
        </BaseButton>
      </div>

      <ul class="-mr-2 min-h-24 flex-1 overflow-y-auto pr-2">
        <li
          v-if="!lines.length"
          class="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500"
        >
          {{ t('transfers.create.emptyLines') }}
        </li>
        <li v-for="line in lines" :key="line.level.productId">
          <LineItemRow
            :name="line.level.product.nameKm"
            :code="line.level.product.code"
            :quantity="line.quantity"
            :decrease-label="t('transfers.create.decrease', { name: line.level.product.nameKm })"
            :quantity-label="t('transfers.create.quantityOf', { name: line.level.product.nameKm })"
            :remove-label="t('transfers.create.remove', { name: line.level.product.nameKm })"
            :increase-label="t('transfers.create.increase', { name: line.level.product.nameKm })"
            :invalid="showErrors && !!lineError(line)"
            text
            @decrease="decrease(line)"
            @increase="add(line.level)"
            @input="line.quantity = $event"
            @remove="remove(line.level.productId)"
          >
            <template v-if="line.level.product.miniPerUnit" #quantity>
              <UnitQuantityInput
                v-model="line.quantity"
                class="w-44"
                :product="line.level.product"
                :label="t('transfers.create.quantityOf', { name: line.level.product.nameKm })"
                :invalid="showErrors && !!lineError(line)"
              />
            </template>
            {{ t('transfers.create.stock', { qty: stockOf(line.level) }) }}
            <p v-if="(showErrors || line.quantity) && lineError(line)" class="text-sm text-red-600">
              {{ lineError(line) }}
            </p>
          </LineItemRow>
        </li>
      </ul>


      <div class="space-y-3 xl:border-t xl:border-slate-100 xl:pt-4">
        <p class="rounded-lg bg-slate-50 px-3 py-2.5 text-center text-sm text-brand-600">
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

    <BaseModal v-model:open="routeOpen" :title="t('transfers.create.chooseRoute')">
      <ul class="space-y-3">
        <li v-for="(option, index) in routes" :key="option.from">
          <BaseButton
            block
            :variant="index === routeIndex ? 'primary' : 'secondary'"
            :aria-pressed="index === routeIndex"
            data-testid="route-option"
            @click="chooseRoute(index)"
          >
            <ArrowText :text="routeLabel(option)" />
          </BaseButton>
        </li>
      </ul>
    </BaseModal>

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
      size="lg"
    >
      <template #aside>
        <TransferSummary :from="from" :to="to" :units="totalUnits" />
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
      </template>

      <template #heading>
        {{ t('transfers.create.productCount', { count: lines.length }, lines.length) }}
      </template>

      <TransferLineList
        :lines="
          lines.map(({ level, quantity }) => ({
            id: level.productId,
            name: level.product.nameKm,
            code: level.product.code,
            quantity: quantity.trim(),
            product: level.product,
          }))
        "
      />

      <template #footer>
        <BaseButton variant="outline" class="min-w-28" :disabled="saving" @click="confirmOpen = false">
          {{ t('transfers.confirm.back') }}
        </BaseButton>
        <BaseButton class="min-w-28" :loading="saving" @click="send">
          {{
            t(mode === 'request' ? 'transfers.create.submitRequest' : 'transfers.create.submitSend')
          }}
        </BaseButton>
      </template>
    </BaseModal>
  </div>
</template>
