<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import CategoryPicker from '@/components/catalog/CategoryPicker.vue'
import MemberFields from '@/components/members/MemberFields.vue'
import MemberPicker from '@/components/members/MemberPicker.vue'
import PaymentModal from '@/components/pos/PaymentModal.vue'
import ReceiptPrint from '@/components/receipt/ReceiptPrint.vue'
import ExchangeRateCard from '@/components/settings/ExchangeRateCard.vue'
import { useMoney } from '@/composables/useMoney'
import { useToast } from '@/composables/useToast'
import { categoryService } from '@/services/categoryService'
import { memberService } from '@/services/memberService'
import { saleService } from '@/services/saleService'
import { stockService } from '@/services/stockService'
import { locationService } from '@/services/locationService'
import { exchangeRateService } from '@/services/exchangeRateService'
import { useAuthStore } from '@/stores/authStore'
import { useCartStore } from '@/stores/cartStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type { Category, CurrentExchangeRate, Location, Member, Product, Receipt, SaleCreateRequest, SaleTender } from '@/types'
import { toApiError } from '@/services/api'
import { paymentPreview } from '@/utils/paymentMath'
import { printReceipt } from '@/utils/print'
import { addQuantity, capQuantity, formatQuantity, formatQuantityGrouped } from '@/utils/quantity'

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
const receiptOpen = computed({ get: () => !!receipt.value, set: (open: boolean) => { if (!open) receipt.value = null } })
const exchangeRate = ref('')
const rateLoadFailed = ref(false)
const rateEditorOpen = ref(false)
const rateSaving = ref(false)
const rateLabel = computed(() => {
  if (exchangeRate.value) return `$1 = ${formatQuantityGrouped(exchangeRate.value, settings.intlLocale)} ៛`
  return t(rateLoadFailed.value ? 'settings.rate.loadError' : 'common.loading')
})
const totalKhr = computed(() => {
  if (!exchangeRate.value) return ''
  const { dueKhr } = paymentPreview(cart.total, '', '', exchangeRate.value)
  return formatQuantityGrouped(dueKhr, settings.intlLocale)
})
const shop = ref<Location | null>(null)
const skuByProductId = computed(() => new Map(products.value.map(product => [product.id, product.code])))
const cartQuantityByProductId = computed(() => new Map(cart.lines.map(line => [line.productId, line.quantity])))
const cartItemCount = computed(() => cart.lines.reduce((count, line) => count + Number(line.quantity), 0))
const matchesProduct = (product: Product, query: string) =>
  `${product.code} ${product.nameKm} ${product.nameEn ?? ''}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
const visibleProducts = computed(() => products.value.filter(p =>
  (!selectedCategory.value || p.categoryId === selectedCategory.value) &&
  matchesProduct(p, search.value)))
const displayName = (p: {nameKm:string;nameEn:string|null}) => locale.value === 'en' ? p.nameEn || p.nameKm : p.nameKm
const categoryOptions = computed(() => [
  { id: '', label: t('products.allCategories'), searchText: t('products.allCategories') },
  ...categories.value.map(category => ({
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
    const sellingShop = locations.find(l => l.canSell && l.isActive)
    if (!sellingShop) throw new Error('shop')
    shop.value = sellingShop
    locationId.value = sellingShop.id
    const catalog = await stockService.allProducts(sellingShop.id)
    products.value = catalog
    available.value = Object.fromEntries(catalog.map(product => [product.id, product.available]))
    // The cart outlives the page (Pinia): lower any line that is now above the shop's stock.
    const lowered = cart.lines.flatMap(line => {
      const next = capQuantity(line.quantity, available.value[line.productId] ?? '0')
      return next?.capped ? [{ productId: line.productId, quantity: next.quantity }] : []
    })
    for (const line of lowered) cart.setQuantity(line.productId, line.quantity)
    if (lowered.length > 0) toast.error(t('pos.cartLowered'))
  } catch (e) { error.value = errorText(e) }
}
async function loadRate() {
  try {
    const { rate } = await exchangeRateService.current()
    if (!exchangeRate.value) exchangeRate.value = rate
  } catch {
    rateLoadFailed.value = true
  }
}

function applySavedRate(rate: CurrentExchangeRate) {
  exchangeRate.value = rate.rate
  rateLoadFailed.value = false
  rateEditorOpen.value = false
}
/** Sets a cart line's quantity, never above what the shop has in stock. */
function setLineQuantity(productId: string, value: string, input?: HTMLInputElement) {
  const line = cart.lines.find(l => l.productId === productId)
  const max = available.value[productId] ?? '0'
  const next = capQuantity(value, max)
  if (!next) { if (input && line) input.value = line.quantity; return }
  if (next.capped) toast.error(t('pos.onlyAvailable', { count: formatQuantity(max) }))
  cart.setQuantity(productId, next.quantity)
  // The store may keep the same value (e.g. 1000 → 5 when it was already 5): show it again.
  if (input) input.value = cart.lines.find(l => l.productId === productId)?.quantity ?? ''
}
function canAddProduct(productId: string) {
  const stock = Number(available.value[productId] ?? '0')
  const inCart = Number(cartQuantityByProductId.value.get(productId) ?? '0')
  return inCart < stock
}

function add(p: Product) {
  if (!canAddProduct(p.id)) { toast.error(t('pos.stockError')); return }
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
      lines: cart.lines.map(line => ({ productId: line.productId, quantity: line.quantity })),
      payments,
    }
    const sale = await saleService.create(body)
    receipt.value = {
      number: sale.receiptNo, issuedAt: sale.createdAt,
      shopName: shop.value?.name ?? 'Shop', cashierName: auth.user?.full_name ?? '',
      ...(selectedMember.value ? {
        memberName: selectedMember.value.name,
        memberLevel: selectedMember.value.level?.name ?? 'noLevel',
      } : {}),
      ...(!selectedMember.value && sale.customerName ? { customerName: sale.customerName } : {}),
      lines: sale.items.map((item, index) => ({
        code: skuByProductId.value.get(cart.lines[index]?.productId ?? ''),
        name: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      })),
      subtotal: sale.total, discountPercent: '0', discountAmount: '0.00',
      total: sale.total, totalKhr: sale.totalKhr,
      payments: sale.payments.map(({ direction, currency, amount }) => ({ direction, currency, amount })),
      creditAmount: sale.creditAmount, isCredit: sale.creditAmount !== '0.00',
    }
    paymentOpen.value = false
    cart.clear()
    toast.success(t('pos.saleComplete'))
    await loadProducts()
  } catch (e) { toast.error(errorText(e)) }
  finally { busy.value = false }
}
</script>

<template>
  <div class="min-h-full xl:h-full xl:min-h-0">
  <div class="grid min-h-full grid-cols-1 auto-rows-min gap-3 p-2 sm:p-3 xl:h-full xl:min-h-0 xl:grid-cols-[minmax(0,1.65fr)_minmax(22rem,0.9fr)] xl:grid-rows-1">
    <section class="flex min-h-[24rem] flex-col gap-3 overflow-hidden rounded-xl bg-white p-3 shadow-sm sm:p-4 xl:min-h-0">
      <div class="shrink-0">
        <h1 class="text-2xl font-bold leading-tight text-slate-900">{{ t('pos.saleHeading') }}</h1>
        <p class="mt-1 text-sm text-slate-500">{{ t('pos.saleSubtitle') }}</p>
      </div>
      <div class="relative z-10 flex shrink-0 flex-wrap items-center gap-2">
        <BaseSearchInput v-model="search" autofocus :label="t('pos.search')" class="min-w-48 flex-1" />
        <CategoryPicker v-model="selectedCategory" :options="categoryOptions" class="ml-auto" />
      </div>
      <p v-if="error" role="alert" class="text-red-700">{{ error }}</p>
      <div class="grid min-h-0 min-w-0 flex-1 content-start grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3 overflow-y-auto p-1">
        <article v-for="p in visibleProducts" :key="p.id" class="relative min-w-0">
          <button
            type="button"
            class="flex h-full w-full min-w-0 flex-col rounded-xl border bg-white p-2.5 text-left transition-[border-color,box-shadow] enabled:hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            :class="
              cartQuantityByProductId.has(p.id)
                ? 'border-brand-600 ring-2 ring-inset ring-brand-600 shadow-lg shadow-brand-600/40'
                : 'border-slate-200'
            "
            :aria-label="t('pos.addItem') + ': ' + displayName(p)"
            :disabled="!canAddProduct(p.id)"
            @click="add(p)"
          >
            <div class="mb-2 grid h-28 w-full place-items-center overflow-hidden rounded-lg border border-slate-100 bg-slate-50 sm:h-40">
              <img v-if="p.thumbnailUrl" :src="p.thumbnailUrl" class="h-28 w-full object-contain p-1 sm:h-40" :alt="displayName(p)" />
              <span v-else class="text-2xl font-semibold text-slate-300" aria-hidden="true">{{ displayName(p).slice(0, 1) }}</span>
            </div>
            <p class="truncate text-xs text-slate-500">{{ displayName(p.category) }}</p>
            <strong class="mt-0.5 line-clamp-2 min-h-6 text-sm leading-6 text-slate-900" :title="`${displayName(p)} • ${p.code}`">{{ displayName(p) }}</strong>
            <strong class="mt-0.5 line-clamp-2 min-h-6 text-sm leading-6 text-slate-900" :title="`${displayName(p)} • ${p.code}`">{{ p.code }}</strong>
            <div class="mt-auto flex w-full flex-wrap items-baseline justify-between gap-x-2 pt-1">
              <span class="text-xs text-slate-500">{{ t('pos.available', { count: formatQuantity(available[p.id] ?? '0') }) }}</span>
              <span class="text-lg font-bold text-emerald-700">{{ format(p.sellPrice) }}</span>
            </div>
          </button>
          <BaseButton
            v-if="cartQuantityByProductId.has(p.id)"
            variant="ghost"
            class="absolute right-1 top-1 size-11 !px-0 !text-slate-500 hover:!bg-transparent hover:!text-slate-800"
            :aria-label="t('pos.removeItem') + ': ' + displayName(p)"
            :title="t('pos.removeItem')"
            @click="cart.removeItem(p.id)"
          >
            <BaseIcon name="x-mark" class="size-5" />
          </BaseButton>
        </article>
        <p v-if="!visibleProducts.length && !error" class="col-span-full py-10 text-center text-sm text-slate-500">{{ t('common.noData') }}</p>
      </div>
    </section>
    <section class="flex min-h-[24rem] flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3 shadow-sm sm:p-4 xl:min-h-0">
      <div class="mb-4">
        <div class="mb-2 flex items-center justify-between"><p class="text-sm font-semibold text-slate-800">{{ t('pos.memberSearch') }}</p><BaseButton v-if="selectedMember" size="sm" variant="secondary" @click="selectedMember=null">{{ t('common.remove') }}</BaseButton></div>
        <MemberPicker
          v-if="!selectedMember"
          v-model="selectedMember"
          allow-create
          @create="openMemberCreate"
        />
        <p v-else class="rounded-lg bg-white px-3 py-2 text-sm font-medium text-emerald-900">{{ selectedMember.name }} · {{ selectedMember.code }}</p>
      </div>
      <header class="mb-3 flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <h2 class="text-xl font-bold text-slate-900">{{ t('pos.cart') }}</h2>
        <div class="flex items-center gap-2">
          <span class="text-xs text-slate-500">{{ t('pos.itemCount', { count: cartItemCount }) }}</span>
          <BaseButton size="sm" variant="ghost-danger" class="bg-white" @click="cart.clear">
            {{ t('pos.clear') }}
          </BaseButton>
        </div>
      </header>
      <div class="min-h-0 flex-1 space-y-1 overflow-y-auto">
        <article v-for="line in cart.lines" :key="line.productId" class="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-slate-100 py-3" data-testid="cart-line">
          <div class="min-w-0"><strong class="block truncate text-sm text-slate-900">{{ line.name }}<span v-if="skuByProductId.has(line.productId)" class="font-bold"> • {{ skuByProductId.get(line.productId) }}</span></strong><div class="mt-1 text-xs text-slate-500">{{ format(line.unitPrice) }} × {{ line.quantity }} = {{ format(cart.lineTotals[line.productId]!) }}</div></div>
          <div class="flex items-center gap-1">
            <button class="size-9 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50" :aria-label="t('pos.decreaseQuantity')" @click="cart.setQuantity(line.productId,addQuantity(line.quantity,'-1'))">−</button>
            <input class="h-9 w-12 rounded-lg border border-slate-200 text-center tabular [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" type="number" min="0.001" step="0.001" :aria-label="t('pos.quantity')" :value="line.quantity" @change="setLineQuantity(line.productId,($event.target as HTMLInputElement).value,$event.target as HTMLInputElement)" />
            <button class="size-9 rounded-lg text-lg text-red-600 hover:bg-red-50" :aria-label="t('pos.removeItem')" @click="cart.removeItem(line.productId)">×</button>
          </div>
        </article>
      </div>
      <footer class="mt-3 space-y-2">
        <div class="flex items-center justify-between px-1 text-sm text-slate-500"><span>{{ t('pos.subtotal') }}</span><span class="tabular">{{ format(cart.total) }}</span></div>
        <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg bg-brand-50 px-3 py-1">
          <span class="text-sm font-medium text-slate-600">{{ t('settings.rate.label') }}</span>
          <div class="ml-auto flex items-center">
            <span class="text-right text-sm font-bold tabular-nums text-slate-900" aria-live="polite" data-testid="pos-exchange-rate">
              {{ rateLabel }}
            </span>
            <BaseButton
              variant="ghost"
              class="size-11 shrink-0 !px-0 !text-brand-600 hover:!bg-transparent hover:!text-brand-700 focus-visible:!outline-brand-600"
              :aria-label="t('settings.rate.edit')"
              :title="t('settings.rate.edit')"
              aria-haspopup="dialog"
              @click="rateEditorOpen = true"
            >
              <BaseIcon name="pencil" class="size-4" />
            </BaseButton>
          </div>
        </div>
        <div class="flex items-center justify-between gap-3 px-4 py-3 text-lg font-bold text-slate-900">
          <span>{{ t('pos.total') }}</span>
          <div class="text-right tabular-nums">
            <div>{{ format(cart.total) }}</div>
            <div v-if="totalKhr" class="text-sm font-semibold text-slate-600" data-testid="pos-total-khr">
              ≈ {{ totalKhr }} ៛
            </div>
          </div>
        </div>
        <BaseButton class="w-full" :disabled="cart.isEmpty || !exchangeRate" @click="paymentOpen=true">{{ t('pos.pay') }}</BaseButton>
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
      <MemberFields v-model:name="memberName" v-model:phone="memberPhone" :disabled="memberSaving" />
      <p v-if="memberError" role="alert" class="text-sm text-red-600">{{ t(memberError) }}</p>
      <div class="flex justify-end gap-2 border-t border-slate-200 pt-4">
        <BaseButton variant="secondary" :disabled="memberSaving" @click="memberCreateOpen = false">
          {{ t('common.cancel') }}
        </BaseButton>
        <BaseButton type="submit" :loading="memberSaving">{{ t('common.save') }}</BaseButton>
      </div>
    </form>
  </BaseModal>
  <BaseModal
    :open="rateEditorOpen"
    :title="t('settings.rate.edit')"
    size="sm"
    @update:open="!rateSaving && (rateEditorOpen = $event)"
  >
    <ExchangeRateCard v-model:saving="rateSaving" embedded @saved="applySavedRate" />
  </BaseModal>
  <PaymentModal v-if="exchangeRate" v-model:open="paymentOpen" :total="cart.total" :rate="exchangeRate" :member="Boolean(selectedMember)" :busy="busy" @submit="pay" />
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
        <BaseButton variant="secondary" @click="receipt=null">{{ t('common.close') }}</BaseButton>
        <BaseButton @click="printCurrentReceipt">{{ t('pos.print') }}</BaseButton>
      </template>
    </BaseModal>
    <ReceiptPrint v-if="receipt" :receipt="receipt" />
  </div>
</template>
