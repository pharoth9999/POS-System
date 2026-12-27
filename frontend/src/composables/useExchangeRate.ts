import { ref } from 'vue'

import { exchangeRateService } from '@/services/exchangeRateService'
import type { CurrentExchangeRate } from '@/types'

// Shared by everything that shows the current rate (the top bar, the POS cart), so a rate set in
// one place shows in the others without a reload.
const rate = ref('')
const failed = ref(false)

export function useExchangeRate() {
  async function load() {
    try {
      rate.value = (await exchangeRateService.current()).rate
      failed.value = false
    } catch {
      failed.value = true
    }
  }

  function apply(next: CurrentExchangeRate) {
    rate.value = next.rate
    failed.value = false
  }

  return { rate, failed, load, apply }
}
