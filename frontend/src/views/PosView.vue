<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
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
import { useCartStore } from '@/stores/cartStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type {
  Category,
  Location,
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
  quantityGreaterThan,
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
const selectedMember = ref<Member | null>(null)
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
const shop = ref<Location | null>(null)
const skuByProductId = computed(
  () => new Map(products.value.map((product) => [product.id, product.code])),
)
const cartQuantityByProductId = computed(
  () => new Map(cart.lines.map((line) => [line.productId, line.quantity])),
)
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
    shop.value = sellingShop
    locationId.value = sellingShop.id
    const catalog = await stockService.allProducts(sellingShop.id)
    products.value = catalog
    available.value = Object.fromEntries(catalog.map((product) => [product.id, product.available]))
    // The cart outlives the page (Pinia): lower any line that is now above the shop's stock.
    const lowered = cart.lines.flatMap((line) => {
      const next = capQuantity(line.quantity, available.value[line.productId] ?? '0')
      return next?.capped ? [{ productId: line.productId, quantity: next.quantity }] : []
    })
    for (const line of lowered) cart.setQuantity(line.productId, line.quantity)
    if (lowered.length > 0) toast.error(t('pos.cartLowered'))
  } catch (e) {
    error.value = errorText(e)
  }
}
/** Sets a cart line's quantity, never above what the shop has in stock. */
function setLineQuantity(productId: string, value: string, input?: HTMLInputElement) {
  const line = cart.lines.find((l) => l.productId === productId)
  const max = available.value[productId] ?? '0'
  const next = capQuantity(value, max)
  if (!next) {
    if (input && line) input.value = line.quantity
    return
  }
  if (next.capped) toast.error(t('pos.onlyAvailable', { count: formatQuantity(max) }))
  cart.setQuantity(productId, next.quantity)
  // The store may keep the same value (e.g. 1000 → 5 when it was already 5): show it again.
  if (input) input.value = cart.lines.find((l) => l.productId === productId)?.quantity ?? ''
}
/** What is still free to sell: the shop's stock minus what is already in the cart. */
function remainingStock(productId: string) {
  const inCart = cartQuantityByProductId.value.get(productId) ?? '0'
  return addQuantity(available.value[productId] ?? '0', `-${inCart}`)
}
function canAddProduct(productId: string) {
  return quantityGreaterThan(remainingStock(productId), '0')
}

function add(p: Product) {
  if (!canAddProduct(p.id)) {
    toast.error(t('pos.stockError'))
    return
  }
  cart.addItem({ productId: p.id, name: displayName(p), unitPrice: p.sellPrice })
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

/** Checks out with the tender from the payment dialog; anything not paid goes on the member's debt. */
async function pay(payments: SaleTender[]) {
  if (busy.value || cart.isEmpty) return
  busy.value = true
  try {
    const body: SaleCreateRequest = {
      locationId: locationId.value,
      ...(selectedMember.value ? { memberId: selectedMember.value.id } : {}),
      lines: cart.lines.map((line) => ({ productId: line.productId, quantity: line.quantity })),
      payments,
    }
    const sale = await saleService.create(body)
    receipt.value = {
      number: sale.receiptNo,
      issuedAt: sale.createdAt,
      shopName: shop.value?.name ?? 'Shop',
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
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      })),
      subtotal: sale.total,
      discountPercent: '0',
      discountAmount: '0.00',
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
      <!-- Below xl the cart sits under the products: cap this panel at one screen so the product
           grid scrolls on its own instead of stretching the page. -->
      <section
        class="flex max-h-[calc(100dvh-var(--app-header-h,4.25rem)-0.75rem)] min-h-[24rem] flex-col gap-3 overflow-hidden xl:max-h-none xl:min-h-0"
      >
        <div
          class="relative z-10 flex shrink-0 flex-wrap items-center gap-2 rounded-xl bg-white p-4 shadow-xs"
        >
          <BaseSearchInput
            v-model="search"
            autofocus
            :label="t('pos.search')"
            class="min-w-48 flex-1"
          />
          <CategoryPicker v-model="selectedCategory" :options="categoryOptions" class="ml-auto" />
        </div>
        <p v-if="error" role="alert" class="text-red-700">{{ error }}</p>
        <div
          class="grid min-h-0 min-w-0 flex-1 content-start grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3 overflow-y-auto p-1"
        >
          <PosProductCard
            v-for="p in visibleProducts"
            :key="p.id"
            :product="p"
            :remaining="remainingStock(p.id)"
            :in-cart="cartQuantityByProductId.has(p.id)"
            class="min-w-0"
            @add="add(p)"
          />
          <p
            v-if="!visibleProducts.length && !error"
            class="col-span-full py-10 text-center text-sm text-slate-500"
          >
            {{ t('common.noData') }}
          </p>
        </div>
      </section>
      <section
        class="flex min-h-[24rem] flex-col overflow-hidden rounded-xl bg-white p-3 shadow-xs sm:p-4 xl:min-h-0"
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
          <article
            v-for="line in cart.lines"
            :key="line.productId"
            class="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-slate-100 py-3"
            data-testid="cart-line"
          >
            <div class="min-w-0">
              <strong class="block truncate text-sm text-slate-900"
                >{{ line.name
                }}<span v-if="skuByProductId.has(line.productId)" class="font-bold">
                  • {{ skuByProductId.get(line.productId) }}</span
                ></strong
              >
              <div class="mt-1 text-xs text-slate-500">
                {{ format(line.unitPrice) }} × {{ line.quantity }} =
                {{ format(cart.lineTotals[line.productId]!) }}
              </div>
            </div>
            <div class="flex items-center gap-1">
              <button
                class="size-9 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                :aria-label="t('pos.decreaseQuantity')"
                @click="cart.setQuantity(line.productId, addQuantity(line.quantity, '-1'))"
              >
                −
              </button>
              <input
                class="h-9 w-12 rounded-lg border border-slate-200 text-center tabular [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                type="number"
                min="0.001"
                step="0.001"
                :aria-label="t('pos.quantity')"
                :value="line.quantity"
                @change="
                  setLineQuantity(
                    line.productId,
                    ($event.target as HTMLInputElement).value,
                    $event.target as HTMLInputElement,
                  )
                "
              />
              <button
                class="size-9 rounded-lg text-lg text-red-600 hover:bg-red-50"
                :aria-label="t('pos.removeItem')"
                @click="cart.removeItem(line.productId)"
              >
                <BaseIcon name="trash" class="mx-auto size-4" />
              </button>
            </div>
          </article>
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
