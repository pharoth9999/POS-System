<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import ReceiptPrint from '@/components/receipt/ReceiptPrint.vue'
import { useMoney } from '@/composables/useMoney'
import { useToast } from '@/composables/useToast'
import { categoryService } from '@/services/categoryService'
import { memberService } from '@/services/memberService'
import { productService } from '@/services/productService'
import { saleService } from '@/services/saleService'
import { stockService } from '@/services/stockService'
import { locationService } from '@/services/locationService'
import { exchangeRateService } from '@/services/exchangeRateService'
import { useAuthStore } from '@/stores/authStore'
import { useCartStore } from '@/stores/cartStore'
import type { Category, Member, PaperFormat, Product, Receipt, SaleCreateRequest, StockLevel } from '@/types'
import { toApiError } from '@/services/api'
import { printReceipt } from '@/utils/print'
import { paymentPreview } from '@/utils/paymentMath'

const { t, locale } = useI18n()
const { format } = useMoney()
const toast = useToast()
const cart = useCartStore()
const auth = useAuthStore()
const products = ref<Product[]>([])
const categories = ref<Category[]>([])
const members = ref<Member[]>([])
const available = ref<Record<string, string>>({})
const locationId = ref('')
const search = ref('')
const memberSearch = ref('')
const selectedCategory = ref('')
const selectedMember = ref<Member | null>(null)
const walkName = ref('')
const walkPhone = ref('')
const error = ref('')
const busy = ref(false)
const paymentOpen = ref(false)
const usd = ref('')
const khr = ref('')
const credit = ref(false)
const receipt = ref<Receipt | null>(null)
const receiptOpen = computed({ get: () => !!receipt.value, set: (open: boolean) => { if (!open) receipt.value = null } })
const paper = ref<PaperFormat>('80mm')
const exchangeRate = ref('4100')
let debounce: ReturnType<typeof setTimeout> | undefined
const preview = computed(() => paymentPreview(cart.total, usd.value, khr.value, exchangeRate.value))
const visibleProducts = computed(() => products.value.filter(p =>
  (!selectedCategory.value || p.categoryId === selectedCategory.value) &&
  (!search.value || `${p.code} ${p.nameKm} ${p.nameEn ?? ''}`.toLocaleLowerCase().includes(search.value.toLocaleLowerCase()))))
const displayName = (p: {nameKm:string;nameEn:string|null}) => locale.value === 'en' ? p.nameEn || p.nameKm : p.nameKm
const errorText = (e: unknown) => {
  const apiError = toApiError(e)
  if (apiError.status === 409) return t('pos.stockError')
  return t(apiError.isNetworkError ? 'errors.network' : 'errors.unexpected')
}

async function loadProducts() {
  try {
    const [list, cats, locations] = await Promise.all([
      productService.list({ page: 1, limit: 100, isActive: true }),
      categoryService.list({ page: 1, limit: 100, isActive: true }),
      locationService.list(),
    ])
    products.value = list.items
    categories.value = cats.items
    const shop = locations.find(l => l.canSell && l.isActive)
    if (!shop) throw new Error('shop')
    locationId.value = shop.id
    const levels = await stockService.allLevels(shop.id)
    available.value = Object.fromEntries(levels.map((level: StockLevel) => [level.productId, level.available]))
  } catch (e) { error.value = errorText(e) }
}
async function loadRate() {
  try { exchangeRate.value = (await exchangeRateService.current()).rate }
  catch (e) { error.value = errorText(e) }
}
watch(memberSearch, value => {
  clearTimeout(debounce)
  debounce = setTimeout(async () => {
    if (!value.trim()) { members.value = []; return }
    try { members.value = (await memberService.list({ search: value.trim(), page: 1, limit: 10 })).items }
    catch (e) { toast.error(errorText(e)) }
  }, 250)
})
function add(p: Product) {
  const remaining = Number(available.value[p.id] ?? '0')
  const inCart = Number(cart.lines.find(line => line.productId === p.id)?.quantity ?? '0')
  if (remaining <= inCart) { toast.error(t('pos.stockError')); return }
  cart.addItem({ productId: p.id, name: displayName(p), unitPrice: p.sellPrice })
}
function keydown(event: KeyboardEvent) {
  if (event.key === 'F2') { event.preventDefault(); paymentOpen.value = true }
  if (event.key === 'F4') { event.preventDefault(); cart.clear() }
  if (event.key === 'Enter' && search.value && visibleProducts.value.length === 1) { event.preventDefault(); add(visibleProducts.value[0]!) }
}
onMounted(() => { void loadProducts(); void loadRate(); window.addEventListener('keydown', keydown) })
onBeforeUnmount(() => { window.removeEventListener('keydown', keydown); clearTimeout(debounce) })
async function pay() {
  if (busy.value || cart.isEmpty) return
  if (credit.value && !selectedMember.value) { toast.error(t('pos.creditMemberRequired')); return }
  busy.value = true
  try {
    const body: SaleCreateRequest = {
      locationId: locationId.value,
      ...(selectedMember.value ? { memberId: selectedMember.value.id } : {}),
      ...(!selectedMember.value && walkName.value.trim() ? { customerName: walkName.value.trim() } : {}),
      ...(!selectedMember.value && walkPhone.value.trim() ? { customerPhone: walkPhone.value.trim() } : {}),
      lines: cart.lines.map(line => ({ productId: line.productId, quantity: line.quantity })),
      payments: [
        ...(usd.value ? [{ method: 'CASH' as const, currency: 'USD' as const, amount: usd.value }] : []),
        ...(khr.value ? [{ method: 'CASH' as const, currency: 'KHR' as const, amount: khr.value }] : []),
        ...(credit.value ? [] : []),
      ],
    }
    const sale = await saleService.create(body)
    receipt.value = {
      number: sale.receiptNo, issuedAt: sale.createdAt,
      shopName: 'Shop', cashierName: auth.user?.full_name ?? '',
      ...(selectedMember.value ? { memberName: selectedMember.value.name } : {}),
      lines: sale.items.map(item => ({ name: item.productName, quantity: item.quantity, unitPrice: item.unitPrice, lineTotal: item.lineTotal })),
      subtotal: sale.total, discountPercent: '0', discountAmount: '0.00', total: sale.total, isCredit: sale.creditAmount !== '0.00',
    }
    paymentOpen.value = false
    cart.clear(); usd.value = ''; khr.value = ''; credit.value = false
    toast.success(t('pos.saleComplete'))
    await loadProducts()
    setTimeout(() => printReceipt(paper.value), 250)
  } catch (e) { toast.error(errorText(e)) }
  finally { busy.value = false }
}
</script>

<template>
  <div class="grid h-full min-h-0 grid-cols-1 gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_minmax(360px,0.8fr)]">
    <section class="flex min-h-0 flex-col gap-3 rounded-xl bg-white p-4 shadow-sm">
      <BaseInput v-model="search" autofocus type="search" :label="t('pos.search')" />
      <div class="flex gap-2 overflow-x-auto pb-1"><button v-for="category in categories" :key="category.id" class="shrink-0 rounded-full border px-3 py-2 text-sm" :class="selectedCategory===category.id?'bg-brand-600 text-white':''" @click="selectedCategory=selectedCategory===category.id?'':category.id">{{ displayName(category) }}</button></div>
      <p v-if="error" role="alert" class="text-red-700">{{ error }}</p>
      <div class="grid min-h-0 flex-1 grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 xl:grid-cols-4">
        <button v-for="p in visibleProducts" :key="p.id" class="rounded-xl border p-3 text-left hover:border-brand-500 disabled:opacity-40" :disabled="Number(available[p.id]??'0')<=0" @click="add(p)">
          <img v-if="p.thumbnailUrl" :src="p.thumbnailUrl" class="mb-2 h-24 w-full rounded object-contain" :alt="displayName(p)" />
          <strong class="line-clamp-2">{{ displayName(p) }}</strong><span class="mt-1 block text-sm text-slate-500">{{ p.code }}</span>
          <span class="mt-2 block font-semibold text-brand-700">{{ format(p.sellPrice) }}</span>
          <span class="text-xs text-slate-500">{{ t('pos.available', { count: available[p.id] ?? '0' }) }}</span>
        </button>
      </div>
    </section>
    <section class="flex min-h-0 flex-col rounded-xl bg-white p-4 shadow-sm">
      <header class="mb-3 flex items-center justify-between"><h1 class="text-xl font-bold">{{ t('pos.cart') }}</h1><BaseButton variant="secondary" @click="cart.clear">{{ t('pos.clear') }} <kbd>F4</kbd></BaseButton></header>
      <div class="mb-3 grid grid-cols-[1fr_auto] gap-2"><BaseInput v-model="memberSearch" :label="t('pos.memberSearch')"/><BaseButton v-if="selectedMember" variant="secondary" @click="selectedMember=null">{{ t('common.remove') }}</BaseButton></div>
      <div v-if="members.length&&!selectedMember" class="mb-3 max-h-28 overflow-y-auto rounded border"><button v-for="member in members" :key="member.id" class="block w-full p-2 text-left hover:bg-slate-50" @click="selectedMember=member;members=[]">{{ member.name }} · {{ member.phone??member.code }}</button></div>
      <p v-if="selectedMember" class="mb-3 rounded bg-emerald-50 p-2">{{ selectedMember.name }} · {{ selectedMember.code }}</p>
      <div v-if="!selectedMember" class="mb-3 grid grid-cols-2 gap-2"><BaseInput v-model="walkName" :label="t('pos.walkName')"/><BaseInput v-model="walkPhone" :label="t('pos.walkPhone')"/></div>
      <div class="min-h-0 flex-1 space-y-2 overflow-y-auto">
        <article v-for="line in cart.lines" :key="line.productId" class="grid grid-cols-[1fr_auto] gap-2 border-b py-2">
          <div><strong>{{ line.name }}</strong><div class="text-sm text-slate-500">{{ format(line.unitPrice) }} × {{ line.quantity }} = {{ format(cart.lineTotals[line.productId]!) }}</div></div>
          <div class="flex items-center gap-1"><button class="rounded border px-2 py-1" @click="cart.setQuantity(line.productId,String(Math.max(0,Number(line.quantity)-1)))">−</button><input class="w-14 rounded border p-1 text-center" type="number" min="0.001" step="0.001" :value="line.quantity" @change="cart.setQuantity(line.productId,($event.target as HTMLInputElement).value)"/><button class="rounded border px-2 py-1" @click="cart.setQuantity(line.productId,String(Number(line.quantity)+1))">+</button><button class="px-2 text-red-600" :aria-label="t('pos.removeItem')" @click="cart.removeItem(line.productId)">×</button></div>
        </article>
      </div>
      <footer class="mt-3 border-t pt-3"><div class="flex justify-between text-xl font-bold"><span>{{ t('pos.total') }}</span><span>{{ format(cart.total) }}</span></div><BaseButton class="mt-3 w-full" :disabled="cart.isEmpty" @click="paymentOpen=true">{{ t('pos.pay') }} <kbd>F2</kbd></BaseButton></footer>
    </section>
    <BaseModal v-model:open="paymentOpen" :title="t('pos.payment')" size="md">
      <div class="space-y-4"><p class="text-2xl font-bold">{{ format(cart.total) }}</p>
        <div class="grid grid-cols-2 gap-3"><BaseInput v-model="usd" type="number" min="0" step="0.01" :label="t('pos.usdReceived')"/><BaseInput v-model="khr" type="number" min="0" step="100" :label="t('pos.khrReceived')"/></div>
        <p class="text-sm text-slate-500">{{ t('pos.exchangeRate', { rate: exchangeRate }) }}</p>
        <div class="rounded bg-slate-50 p-3"><p>{{ t('pos.changeUsd') }} <strong>{{ format(preview.changeUsd) }}</strong></p><p>{{ t('pos.changeKhr') }} <strong>{{ preview.changeKhr }} ៛</strong></p><p v-if="preview.remainingUsd!=='0.00'">{{ t('pos.remaining') }} {{ format(preview.remainingUsd) }}</p></div>
        <label v-if="selectedMember" class="flex items-center gap-2"><input v-model="credit" type="checkbox" />{{ t('pos.credit') }}</label>
      </div>
      <template #footer><BaseButton variant="secondary" @click="paymentOpen=false">{{ t('common.cancel') }}</BaseButton><BaseButton :loading="busy" @click="pay">{{ t('pos.completeSale') }}</BaseButton></template>
    </BaseModal>
    <BaseModal v-model:open="receiptOpen" :title="t('pos.receiptReady')" size="sm"><p>{{ receipt?.number }}</p><label>{{ t('pos.paper') }} <select v-model="paper"><option value="80mm">80mm</option><option value="a4">A4</option></select></label><template #footer><BaseButton @click="receipt && printReceipt(paper);receipt=null">{{ t('pos.print') }}</BaseButton><BaseButton variant="secondary" @click="receipt=null">{{ t('common.close') }}</BaseButton></template></BaseModal>
    <ReceiptPrint v-if="receipt" :receipt="receipt" :format="paper" />
  </div>
</template>
