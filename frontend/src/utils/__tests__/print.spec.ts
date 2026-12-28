import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { printPage, printReceipt } from '@/utils/print'

describe('printReceipt', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div class="print-area"></div>'
    vi.spyOn(window, 'print').mockImplementation(() => {})
  })

  afterEach(() => {
    window.dispatchEvent(new Event('afterprint'))
    document.body.innerHTML = ''
    document.head.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('sets an 80mm page height to fit the measured receipt', async () => {
    const receipt = document.querySelector<HTMLElement>('.print-area')!
    Object.defineProperty(receipt, 'getBoundingClientRect', {
      value: () => ({ height: 200 }),
    })

    await printReceipt()

    expect(document.documentElement.dataset.print).toBe('80mm')
    expect(document.getElementById('print-page-size')?.textContent).toBe(
      '@page { size: 80mm 55mm; margin: 0; @top-left { content: none; } @top-center { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-center { content: none; } @bottom-right { content: none; } }',
    )
    expect(window.print).toHaveBeenCalledOnce()
  })

  it('uses A4 portrait for the A4 layout', async () => {
    await printReceipt('A4')
    expect(document.documentElement.dataset.print).toBe('A4')
    expect(document.getElementById('print-page-size')?.textContent).toContain('@page { size: A4 portrait; margin: 12mm;')
    expect(window.print).toHaveBeenCalledOnce()
  })

  it('fails clearly when the receipt is not mounted', async () => {
    document.body.innerHTML = ''

    await expect(printReceipt()).rejects.toThrow('Cannot print: receipt content is not mounted.')
  })
})

describe('printPage', () => {
  afterEach(() => {
    document.head.innerHTML = ''
    delete document.documentElement.dataset.print
    vi.restoreAllMocks()
  })

  it('prints the screen on A4 in page mode', async () => {
    vi.spyOn(window, 'print').mockImplementation(() => {})

    await printPage()

    expect(document.documentElement.dataset.print).toBe('page')
    expect(document.getElementById('print-page-size')?.textContent).toContain(
      '@page { size: A4 portrait; margin: 10mm;',
    )
    expect(window.print).toHaveBeenCalledOnce()
  })
})
