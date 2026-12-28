const PAGE_STYLE_ID = 'print-page-size'
const MM_PER_CSS_PIXEL = 25.4 / 96

/**
 * Prints the <ReceiptPrint> on the selected paper size.
 *
 * @page can't be switched by a CSS class, so this injects the right @page
 * rule and sets <html data-print> for the width and type size rules in
 * assets/print.css before opening Chrome's preview. Keep the selected layout
 * active after window.print() returns: Chrome may render preview asynchronously.
 */
export type ReceiptPaperSize = '80mm' | 'A4'

const NO_MARGIN_BOXES =
  '@top-left { content: none; } @top-center { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-center { content: none; } @bottom-right { content: none; }'

/**
 * Prints the page on screen on A4 (the Dashboard's Print report). Sets <html data-print="page">:
 * assets/print.css then shows the app instead of the receipt, without the sidebar, the top bar
 * and anything marked `print:hidden`.
 */
export async function printPage(): Promise<void> {
  const html = document.documentElement
  html.dataset.print = 'page'
  await document.fonts?.ready
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

  let style = document.getElementById(PAGE_STYLE_ID)
  if (!style) {
    style = document.createElement('style')
    style.id = PAGE_STYLE_ID
    document.head.appendChild(style)
  }
  style.textContent = `@page { size: A4 portrait; margin: 10mm; ${NO_MARGIN_BOXES} }`
  window.print()
}

export async function printReceipt(paperSize: ReceiptPaperSize = '80mm'): Promise<void> {
  const html = document.documentElement
  const receipt = document.querySelector<HTMLElement>('.print-area')
  if (!receipt) throw new Error('Cannot print: receipt content is not mounted.')

  html.dataset.print = paperSize
  await document.fonts?.ready
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  const pageHeight = Math.ceil(receipt.getBoundingClientRect().height * MM_PER_CSS_PIXEL + 2)

  let style = document.getElementById(PAGE_STYLE_ID)
  if (!style) {
    style = document.createElement('style')
    style.id = PAGE_STYLE_ID
    document.head.appendChild(style)
  }
  style.textContent =
    paperSize === '80mm'
      ? `@page { size: 80mm ${pageHeight}mm; margin: 0; @top-left { content: none; } @top-center { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-center { content: none; } @bottom-right { content: none; } }`
      : '@page { size: A4 portrait; margin: 12mm; @top-left { content: none; } @top-center { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-center { content: none; } @bottom-right { content: none; } }'

  window.print()
}
