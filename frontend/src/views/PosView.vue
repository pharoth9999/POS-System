<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import LineItemRow from '@/components/base/LineItemRow.vue'
import PillToggle from '@/components/base/PillToggle.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import CategoryPicker from '@/components/catalog/CategoryPicker.vue'
import PosProductCard from '@/components/pos/PosProductCard.vue'
import MemberFields from '@/components/members/MemberFields.vue'
import MemberPicker from '@/components/members/MemberPicker.vue'
import PaymentModal from '@/components/pos/PaymentModal.vue'
import ReceiptPrint from '@/components/receipt/ReceiptPrint.vue'
import { useExchangeRate } from '@/composables/useExchangeRate'
import { useMoney } from '@/composables/useMoney'
import { useToast } from '@/composables/useToast'
import { categoryService } from '@/services/categoryService'
import { memberService } from '@/services/memberService'
import { saleService } from '@/services/saleService'
import { stockService } from '@/services/stockService'
import { locationService } from '@/services/locationService'
import { useAuthStore } from '@/stores/authStore'
import { type CartLine, cartLineKey, useCartStore } from '@/stores/cartStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type {
  Category,
  Member,
  Product,
  Receipt,
  SaleCreateRequest,
  SaleTender,
} from '@/types'
import { toApiError } from '@/services/api'
import { paymentPreview } from '@/utils/paymentMath'
import { printReceipt } from '@/utils/print'
import {
  addQuantity,
  capQuantity,
  formatQuantity,
  formatQuantityGrouped,
  inStockUnits,
  quantityGreaterThan,
  sumQuantities,
  unitName,
  wholeUnits,
} from '@/utils/quantity'

const { t, locale } = useI18n()
const { format } = useMoney()
const toast = useToast()
const cart = useCartStore()
const auth = useAuthStore()
const settings = useSettingsStore()
const products = ref<Product[]>([])
const categories = ref<Category[]>([])
const available = ref<Record<string, string>>({})
const locationId = ref('')
const search = ref('')
const selectedCategory = ref('')
/** Which unit the cards sell, for products that have two. */
const sellUnit = ref<'main' | 'mini'>('main')
const hasMiniProducts = computed(() => products.value.some((p) => p.miniPerUnit))
const selectedMember = ref<Member | null>(null)
/** Below `xl` the products and the cart are two steps; this is the cart one. */
const showCart = ref(false)
// Paid or cleared: back to the products.
watch(
  () => cart.isEmpty,
  (empty) => {
    if (empty) showCart.value = false
  },
)
const memberCreateOpen = ref(false)
const memberName = ref('')
const memberPhone = ref('')
const memberSaving = ref(false)
const memberError = ref('')
const error = ref('')
const busy = ref(false)
const paymentOpen = ref(false)
const receipt = ref<Receipt | null>(null)
const receiptOpen = computed({
  get: () => !!receipt.value,
  set: (open: boolean) => {
    if (!open) receipt.value = null
  },
})
// Shared with the top bar's rate pill, so a rate edited there updates the totals here.
const { rate: exchangeRate, load: loadRate } = useExchangeRate()
const totalKhr = computed(() => {
  if (!exchangeRate.value) return ''
  const { dueKhr } = paymentPreview(cart.total, '', '', exchangeRate.value)
  return formatQuantityGrouped(dueKhr, settings.intlLocale)
})
const skuByProductId = computed(
  () => new Map(products.value.map((product) => [product.id, product.code])),
)
/** What the cart takes from each product's stock: its case line and can line together. */
const cartQuantityByProductId = computed(() => {
  const taken = new Map<string, string>()
  for (const line of cart.lines)
    taken.set(
      line.productId,
      sumQuantities([
        taken.get(line.productId) ?? '0',
        inStockUnits(line.quantity, line.miniPerUnit, line.mini),
      ]),
    )
  return taken
})
const cartItemCount = computed(() =>
  cart.lines.reduce((count, line) => count + Number(line.quantity), 0),
)
const matchesProduct = (product: Product, query: string) =>
  `${product.code} ${product.nameKm} ${product.nameEn ?? ''}`
    .toLocaleLowerCase()
    .includes(query.trim().toLocaleLowerCase())
const visibleProducts = computed(() =>
  products.value.filter(
    (p) =>
      (!selectedCategory.value || p.categoryId === selectedCategory.value) &&
      matchesProduct(p, search.value),
  ),
)
const displayName = (p: { nameKm: string; nameEn: string | null }) =>
  locale.value === 'en' ? p.nameEn || p.nameKm : p.nameKm
const categoryOptions = computed(() => [
  { id: '', label: t('products.allCategories'), searchText: t('products.allCategories') },
  ...categories.value.map((category) => ({
    id: category.id,
    label: displayName(category),
    searchText: `${category.nameKm} ${category.nameEn ?? ''}`,
  })),
])
const errorText = (e: unknown) => {
  const apiError = toApiError(e)
  if (apiError.status === 409) return t('pos.stockError')
  return t(apiError.isNetworkError ? 'errors.network' : 'errors.unexpected')
}

async function printCurrentReceipt() {
  if (!receipt.value) return
  await printReceipt(settings.receiptPaperSize)
}

async function loadProducts() {
  try {
    const [cats, locations] = await Promise.all([
      categoryService.list({ page: 1, limit: 100, isActive: true }),
      locationService.list(),
    ])
    categories.value = cats.items
    const sellingShop = locations.find((l) => l.canSell && l.isActive)
    if (!sellingShop) throw new Error('shop')
    locationId.value = sellingShop.id
    const catalog = await stockService.allProducts(sellingShop.id)
    products.value = catalog
    available.value = Object.fromEntries(catalog.map((product) => [product.id, product.available]))
    // The cart outlives the page (Pinia): lower any line that is now above the shop's stock.
    // One by one: lowering a product's case line can leave enough for its can line.
    let lowered = false
    for (const line of cart.lines) {
      const next = capQuantity(line.quantity, lineMax(line))
      if (!next?.capped) continue
      cart.setQuantity(cartLineKey(line), next.quantity)
      lowered = true
    }
    if (lowered) toast.error(t('pos.cartLowered'))
  } catch (e) {
    error.value = errorText(e)
  }
}
/**
 * The most this line can sell, in its own unit: the shop's stock minus what the product's other
 * line takes. Only whole cases when the product is also sold by the can.
 */
function lineMax(line: CartLine) {
  const others = cart.lines
    .filter((l) => l.productId === line.productId && l.mini !== line.mini)
    .map((l) => inStockUnits(l.quantity, l.miniPerUnit, l.mini))
  const free = addQuantity(available.value[line.productId] ?? '0', `-${sumQuantities(others)}`)
  return line.miniPerUnit && !line.mini ? wholeUnits(free, line.miniPerUnit) : free
}
/** Sets a cart line's quantity, never above what the shop has in stock. */
function setLineQuantity(line: CartLine, value: string, input?: HTMLInputElement) {
  const key = cartLineKey(line)
  const max = lineMax(line)
  const next = capQuantity(value, max)
  if (!next) {
    if (input) input.value = line.quantity
    return
  }
  if (next.capped) toast.error(t('pos.onlyAvailable', { count: formatQuantity(max) }))
  cart.setQuantity(key, next.quantity)
  // The store may keep the same value (e.g. 1000 → 5 when it was already 5): show it again.
  if (input) input.value = cart.lines.find((l) => cartLineKey(l) === key)?.quantity ?? ''
}
/** What is still free to sell: the shop's stock minus what is already in the cart. */
function remainingStock(productId: string) {
  const inCart = cartQuantityByProductId.value.get(productId) ?? '0'
  return addQuantity(available.value[productId] ?? '0', `-${inCart}`)
}
function canAddProduct(p: Product, mini: boolean) {
  const left = remainingStock(p.id)
  return quantityGreaterThan(p.miniPerUnit && !mini ? wholeUnits(left, p.miniPerUnit) : left, '0')
}

/** Adds one: a case, or a can (`mini`) at its own price on its own line. */
function add(p: Product, mini = false) {
  if (!canAddProduct(p, mini)) {
    toast.error(t('pos.stockError'))
    return
  }
  cart.addItem({
    productId: p.id,
    name: displayName(p),
    unitPrice: mini ? p.miniSellPrice! : p.sellPrice,
    ...(p.miniPerUnit
      ? {
          miniPerUnit: p.miniPerUnit,
          unit: unitName(mini ? p.miniUnit : p.unit, locale.value),
          ...(mini ? { mini } : {}),
        }
      : {}),
  })
}
onMounted(() => {
  void loadProducts()
  void loadRate()
})

function openMemberCreate() {
  memberName.value = ''
  memberPhone.value = ''
  memberError.value = ''
  memberCreateOpen.value = true
}

async function createMember() {
  if (memberSaving.value) return
  const name = memberName.value.trim()
  const phone = memberPhone.value.trim()
  if (!name) {
    memberError.value = 'validation.required'
    return
  }

  memberError.value = ''
  memberSaving.value = true
  try {
    selectedMember.value = await memberService.create({ name, ...(phone ? { phone } : {}) })
    memberCreateOpen.value = false
    toast.success(t('members.created'))
  } catch (err) {
    const { status, isNetworkError } = toApiError(err)
    if (status === 409) memberError.value = 'members.duplicatePhone'
    else if (status === 400) memberError.value = 'members.invalid'
    else memberError.value = isNetworkError ? 'errors.network' : 'errors.unexpected'
  } finally {
    memberSaving.value = false
  }
}

/**
 * Checks out with the tender from the payment dialog; anything not paid goes on the member's debt.
 * With `print` the receipt prints at once, and the Sale complete window stays for another copy or
 * paper size.
 */
async function pay(payments: SaleTender[], print: boolean) {
  if (busy.value || cart.isEmpty) return
  busy.value = true
  try {
    const body: SaleCreateRequest = {
      locationId: locationId.value,
      ...(selectedMember.value ? { memberId: selectedMember.value.id } : {}),
      lines: cart.lines.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        ...(line.mini ? { mini: true } : {}),
      })),
      payments,
    }
    const sale = await saleService.create(body)
    const saved: Receipt = {
      number: sale.receiptNo,
      issuedAt: sale.createdAt,
      cashierName: auth.user?.full_name ?? '',
      ...(selectedMember.value
        ? {
            memberName: selectedMember.value.name,
            memberLevel: selectedMember.value.level?.name ?? 'noLevel',
          }
        : {}),
      ...(!selectedMember.value && sale.customerName ? { customerName: sale.customerName } : {}),
      lines: sale.items.map((item, index) => ({
        code: skuByProductId.value.get(cart.lines[index]?.productId ?? ''),
        name: item.productName,
        quantity: item.quantity,
        ...(item.unitName ? { unit: item.unitName } : {}),
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      })),
      total: sale.total,
      totalKhr: sale.totalKhr,
      payments: sale.payments.map(({ direction, currency, amount }) => ({
        direction,
        currency,
        amount,
      })),
      creditAmount: sale.creditAmount,
      isCredit: sale.creditAmount !== '0.00',
    }
    paymentOpen.value = false
    cart.clear()
    toast.success(t('pos.saleComplete'))
    if (print) {
      receipt.value = saved
      await nextTick()
      try {
        await printCurrentReceipt()
      } catch {
        // The sale is saved; the window has a Print button to try again.
      }
    }
    await loadProducts()
  } catch (e) {
    toast.error(errorText(e))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="min-h-full xl:h-full xl:min-h-0">
    <div
      class="grid min-h-full grid-cols-1 auto-rows-min gap-3 p-2 pt-0 sm:p-3 sm:pt-0 xl:h-full xl:min-h-0 xl:grid-cols-[minmax(0,1.65fr)_minmax(22rem,0.9fr)] xl:grid-rows-1"
    >
      <!-- Below xl the products and the cart are two steps. This panel is one screen high, so the
           product grid scrolls on its own and the cart button stays in view. -->
      <section
        class="flex max-h-[calc(100dvh-var(--app-header-h,4.25rem)-0.75rem)] min-h-[24rem] flex-col gap-3 overflow-hidden xl:max-h-none xl:min-h-0"
        :class="showCart && 'max-xl:hidden'"
      >
        <div
          class="relative z-10 flex shrink-0 flex-wrap items-center gap-2 rounded-xl bg-white p-3 shadow-xs sm:p-4"
        >
          <BaseSearchInput
            v-model="search"
            autofocus
            :label="t('pos.search')"
            class="min-w-48 flex-1"
          />
          <PillToggle
            v-if="hasMiniProducts"
            v-model="sellUnit"
            :label="t('pos.sellUnit')"
            :options="[
              { value: 'main', label: t('pos.unitMain') },
              { value: 'mini', label: t('pos.unitMini') },
            ]"
            data-testid="sell-unit"
          />
          <CategoryPicker v-model="selectedCategory" :options="categoryOptions" class="ml-auto" />
        </div>
        <p v-if="error" role="alert" class="text-red-700">{{ error }}</p>
        <div
          class="grid min-h-0 min-w-0 flex-1 auto-rows-max content-start grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3 overflow-y-auto p-1"
        >
          <PosProductCard
            v-for="p in visibleProducts"
            :key="p.id"
            :product="p"
            :remaining="remainingStock(p.id)"
            :in-cart="cartQuantityByProductId.has(p.id)"
            :mini="sellUnit === 'mini'"
            class="min-w-0"
            @add="(mini) => add(p, mini)"
          />
          <p
            v-if="!visibleProducts.length && !error"
            class="col-span-full py-10 text-center text-sm text-slate-500"
          >
            {{ t('common.noData') }}
          </p>
        </div>
        <BaseButton
          v-if="!cart.isEmpty"
          size="lg"
          block
          class="shrink-0 !justify-between xl:hidden"
          data-testid="view-cart"
          @click="showCart = true"
        >
          <span class="flex items-center gap-2">
            <BaseIcon name="cart" class="size-5" />
            {{ t('pos.viewCart') }} · {{ t('pos.itemCount', { count: cartItemCount }) }}
          </span>
          <span class="tabular-nums">{{ format(cart.total) }}</span>
        </BaseButton>
      </section>
      <button
        v-if="showCart"
        type="button"
        class="inline-flex min-h-9 items-center gap-1 justify-self-start text-sm text-slate-500 hover:text-slate-800 xl:hidden"
        data-testid="back-to-products"
        @click="showCart = false"
      >
        <BaseIcon name="chevron-left" class="size-4" /> {{ t('pos.backToProducts') }}
      </button>
      <section
        class="flex min-h-[24rem] flex-col overflow-hidden rounded-xl bg-white p-3 shadow-xs sm:p-4 xl:min-h-0"
        :class="!showCart && 'max-xl:hidden'"
      >
        <div class="mb-4">
          <div class="mb-2 flex items-center justify-between">
            <p class="text-sm font-semibold text-slate-800">{{ t('pos.memberSearch') }}</p>
            <BaseButton
              v-if="selectedMember"
              size="sm"
              variant="secondary"
              @click="selectedMember = null"
              >{{ t('common.remove') }}</BaseButton
            >
          </div>
          <MemberPicker
            v-if="!selectedMember"
            v-model="selectedMember"
            allow-create
            @create="openMemberCreate"
          />
          <p v-else class="rounded-lg bg-white px-3 py-2 text-sm font-medium text-emerald-900">
            {{ selectedMember.name }} · {{ selectedMember.code }}
          </p>
        </div>
        <header
          class="-mx-3 mb-3 flex items-center justify-between gap-2 border-b border-slate-200 px-3 pb-3 sm:-mx-4 sm:px-4"
        >
          <h2 class="text-lg font-bold text-slate-900">{{ t('pos.cart') }}</h2>
          <span class="text-xs text-slate-500">{{
            t('pos.itemCount', { count: cartItemCount })
          }}</span>
        </header>
        <div class="min-h-0 flex-1 space-y-1 overflow-y-auto">
          <div
            v-if="cart.isEmpty"
            class="grid min-h-40 place-items-center rounded-xl bg-slate-100 text-center text-sm font-semibold text-slate-400"
          >
            <div>
              <BaseIcon name="cart" class="mx-auto mb-2 size-6" />
              {{ t('pos.emptyCart') }}
            </div>
          </div>
          <LineItemRow
            v-for="line in cart.lines"
            :key="cartLineKey(line)"
            :name="line.name"
            :code="skuByProductId.get(line.productId)"
            :quantity="line.quantity"
            :decrease-label="t('pos.decreaseQuantity')"
            :quantity-label="t('pos.quantity')"
            :remove-label="t('pos.removeItem')"
            data-testid="cart-line"
            @decrease="cart.setQuantity(cartLineKey(line), addQuantity(line.quantity, '-1'))"
            @change="(value, element) => setLineQuantity(line, value, element)"
            @remove="cart.removeItem(cartLineKey(line))"
          >
            {{ format(line.unitPrice) }} × {{ line.quantity
            }}<template v-if="line.unit">{{ ` ${line.unit}` }}</template> =
            {{ format(cart.lineTotals[cartLineKey(line)]!) }}
          </LineItemRow>
        </div>
        <footer class="mt-3 space-y-2">
          <div class="flex items-center justify-between px-1 text-sm text-slate-500">
            <span>{{ t('pos.subtotal') }}</span
            ><span class="tabular">{{ format(cart.total) }}</span>
          </div>
          <div
            class="flex items-center justify-between gap-3 px-4 py-3 text-lg font-bold text-brand-700 bg-brand-50 rounded-xl" 
          >
            <span>{{ t('pos.total') }}</span>
            <div class="text-right tabular-nums">
              <div>{{ format(cart.total) }}</div>
              <div
                v-if="totalKhr"
                class="text-sm font-semibold text-slate-600"
                data-testid="pos-total-khr"
              >
                ≈ {{ totalKhr }} ៛
              </div>
            </div>
          </div>
          <BaseButton
            class="w-full"
            :disabled="cart.isEmpty || !exchangeRate"
            @click="paymentOpen = true"
            >{{ t('pos.pay') }}</BaseButton
          >
          <BaseButton
            class="w-full"
            :class="!cart.isEmpty && '!text-red-600 !ring-red-600 hover:!bg-red-50'"
            variant="secondary"
            :disabled="cart.isEmpty"
            @click="cart.clear"
          >
            <BaseIcon name="trash" class="size-4" />
            {{ t('pos.clear') }}
          </BaseButton>
        </footer>
      </section>
    </div>
    <BaseModal
      :open="memberCreateOpen"
      :title="t('members.add')"
      size="sm"
      @update:open="!memberSaving && (memberCreateOpen = $event)"
    >
      <form class="space-y-4" @submit.prevent="createMember">
        <MemberFields
          v-model:name="memberName"
          v-model:phone="memberPhone"
          :disabled="memberSaving"
        />
        <p v-if="memberError" role="alert" class="text-sm text-red-600">{{ t(memberError) }}</p>
        <div class="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <BaseButton
            variant="secondary"
            :disabled="memberSaving"
            @click="memberCreateOpen = false"
          >
            {{ t('common.cancel') }}
          </BaseButton>
          <BaseButton type="submit" :loading="memberSaving">{{ t('common.save') }}</BaseButton>
        </div>
      </form>
    </BaseModal>
    <PaymentModal
      v-if="exchangeRate"
      v-model:open="paymentOpen"
      :total="cart.total"
      :rate="exchangeRate"
      :member="Boolean(selectedMember)"
      :busy="busy"
      @submit="pay"
    />
    <BaseModal v-model:open="receiptOpen" :title="t('pos.receiptReady')" size="sm">
      <p>{{ receipt?.number }}</p>
      <fieldset class="mt-4">
        <legend class="mb-2 text-sm font-medium text-slate-700">{{ t('pos.paper') }}</legend>
        <div class="grid grid-cols-2 gap-2" role="group" :aria-label="t('pos.paper')">
          <BaseButton
            :variant="settings.receiptPaperSize === '80mm' ? 'primary' : 'secondary'"
            :aria-pressed="settings.receiptPaperSize === '80mm'"
            data-testid="receipt-paper-80mm"
            @click="settings.setReceiptPaperSize('80mm')"
          >
            80 mm
          </BaseButton>
          <BaseButton
            :variant="settings.receiptPaperSize === 'A4' ? 'primary' : 'secondary'"
            :aria-pressed="settings.receiptPaperSize === 'A4'"
            data-testid="receipt-paper-a4"
            @click="settings.setReceiptPaperSize('A4')"
          >
            A4
          </BaseButton>
        </div>
      </fieldset>
      <template #footer>
        <BaseButton variant="secondary" @click="receipt = null">{{ t('common.close') }}</BaseButton>
        <BaseButton @click="printCurrentReceipt">{{ t('pos.print') }}</BaseButton>
      </template>
    </BaseModal>
    <ReceiptPrint v-if="receipt" :receipt="receipt" />
  </div>
</template>
