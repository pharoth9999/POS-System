import { Decimal } from 'decimal.js'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import type { MoneyString } from '@/types'
import { lineTotal, sumMoney, toMoneyString } from '@/utils/money'

export interface CartLine {
  productId: string
  name: string
  /** Sell price from the API, e.g. "2.50". */
  unitPrice: MoneyString
  /** decimal(12,3) as a string, e.g. "1" or "1.5". */
  quantity: string
}

/**
 * The POS cart. All money math lives here (through utils/money), never in
 * components. Totals are exact until the final toMoneyString().
 *
 * These totals are a preview: the backend recomputes and saves the real
 * numbers at checkout, and the receipt prints the backend's values.
 */
export const useCartStore = defineStore('cart', () => {
  const lines = ref<CartLine[]>([])

  /** Display strings, rounded once at the end. */
  const total = computed(() =>
    toMoneyString(sumMoney(lines.value.map((line) => lineTotal(line.unitPrice, line.quantity)))),
  )
  const lineTotals = computed<Record<string, MoneyString>>(() =>
    Object.fromEntries(
      lines.value.map((line) => [
        line.productId,
        toMoneyString(lineTotal(line.unitPrice, line.quantity)),
      ]),
    ),
  )
  const isEmpty = computed(() => lines.value.length === 0)

  function addItem(item: Omit<CartLine, 'quantity'>, quantity = '1') {
    const existing = lines.value.find((line) => line.productId === item.productId)
    if (existing) {
      existing.quantity = new Decimal(existing.quantity).plus(quantity).toString()
    } else {
      lines.value.push({ ...item, quantity })
    }
  }

  /** A quantity of 0 or less removes the line. */
  function setQuantity(productId: string, quantity: string) {
    if (new Decimal(quantity).lte(0)) return removeItem(productId)
    const line = lines.value.find((l) => l.productId === productId)
    if (line) line.quantity = new Decimal(quantity).toString()
  }

  function removeItem(productId: string) {
    lines.value = lines.value.filter((line) => line.productId !== productId)
  }

  function clear() {
    lines.value = []
  }

  return {
    lines,
    total,
    lineTotals,
    isEmpty,
    addItem,
    setQuantity,
    removeItem,
    clear,
  }
})
