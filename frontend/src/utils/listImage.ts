/**
 * Draws a simple list (title, a few info lines, a table, a total) on an A4 portrait page and
 * returns it as a PNG, e.g. a transfer's product list to share in a chat or print. Uses the app's
 * font, so Khmer renders the same as on screen. No library: plain canvas 2D.
 */
export interface ListImageColumn {
  label: string
  /** Share of the table width (the shares should add up to 1). */
  width: number
  align?: 'left' | 'right'
  /** Bold cells, e.g. the quantity. */
  bold?: boolean
}

export interface ListImage {
  /** Centred at the top of the page. */
  title: string
  subtitle?: string
  /** Smaller grey lines under the subtitle (who, when, note). */
  meta?: string[]
  columns: ListImageColumn[]
  /** One string per column. */
  rows: string[][]
  footer?: string
}

/** A4 portrait at 96 dpi (210 × 297 mm); drawn at 2× so the PNG is 1588 × 2246 px. */
const WIDTH = 794
const PAGE_HEIGHT = 1123
const PAD = 48
const ROW_H = 44
const HEAD_H = 40
const SCALE = 2
const COLORS = { title: '#0f172a', text: '#1e293b', muted: '#475569', line: '#e2e8f0', head: '#f1f5f9' }

/** The app's font stack (Kantumruy Pro first), read from the Tailwind theme. */
function fontFamily(): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim()
  return value || "'Kantumruy Pro', sans-serif"
}

/** Cuts text to fit `max` pixels, ending in "…". */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text
  let end = text.length
  while (end > 0 && ctx.measureText(`${text.slice(0, end)}…`).width > max) end -= 1
  return `${text.slice(0, end)}…`
}

/** The content's height; a page grows past A4 only when the list is longer than one page. */
export function listImageHeight(image: ListImage): number {
  return Math.max(PAGE_HEIGHT, contentHeight(image))
}

function contentHeight(image: ListImage): number {
  return (
    PAD +
    36 +
    (image.subtitle ? 30 : 0) +
    (image.meta?.length ?? 0) * 24 +
    16 +
    HEAD_H +
    image.rows.length * ROW_H +
    (image.footer ? 44 : 0) +
    PAD
  )
}

export async function renderListImage(image: ListImage): Promise<Blob> {
  await document.fonts?.ready
  const height = listImageHeight(image)
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH * SCALE
  canvas.height = height * SCALE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available')
  ctx.scale(SCALE, SCALE)
  const family = fontFamily()
  const font = (size: number, weight = 400) => `${weight} ${size}px ${family}`
  const inner = WIDTH - PAD * 2

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, WIDTH, height)
  ctx.textBaseline = 'middle'

  let y = PAD + 18
  ctx.fillStyle = COLORS.title
  ctx.font = font(24, 700)
  // The title is the page heading: centred.
  ctx.textAlign = 'center'
  ctx.fillText(fit(ctx, image.title, inner), WIDTH / 2, y)
  ctx.textAlign = 'left'
  y += 18
  if (image.subtitle) {
    y += 15
    ctx.fillStyle = COLORS.text
    ctx.font = font(18, 600)
    ctx.fillText(fit(ctx, image.subtitle, inner), PAD, y)
    y += 15
  }
  ctx.fillStyle = COLORS.muted
  ctx.font = font(14)
  for (const line of image.meta ?? []) {
    y += 12
    ctx.fillText(fit(ctx, line, inner), PAD, y)
    y += 12
  }
  y += 16

  // Column edges, then the header band.
  const edges: number[] = []
  let x = PAD
  for (const column of image.columns) {
    edges.push(x)
    x += column.width * inner
  }
  const cell = (column: ListImageColumn, index: number, text: string, top: number, h: number) => {
    const left = edges[index]! + 12
    const width = column.width * inner - 24
    const shown = fit(ctx, text, width)
    ctx.textAlign = column.align === 'right' ? 'right' : 'left'
    ctx.fillText(shown, column.align === 'right' ? left + width : left, top + h / 2)
    ctx.textAlign = 'left'
  }

  ctx.fillStyle = COLORS.head
  ctx.fillRect(PAD, y, inner, HEAD_H)
  ctx.fillStyle = COLORS.muted
  ctx.font = font(13, 600)
  image.columns.forEach((column, index) => cell(column, index, column.label, y, HEAD_H))
  y += HEAD_H

  for (const row of image.rows) {
    image.columns.forEach((column, index) => {
      ctx.fillStyle = COLORS.text
      ctx.font = font(15, column.bold ? 700 : 400)
      cell(column, index, row[index] ?? '', y, ROW_H)
    })
    y += ROW_H
    ctx.fillStyle = COLORS.line
    ctx.fillRect(PAD, y - 1, inner, 1)
  }

  if (image.footer) {
    ctx.fillStyle = COLORS.text
    ctx.font = font(15, 600)
    ctx.textAlign = 'right'
    ctx.fillText(fit(ctx, image.footer, inner), PAD + inner, y + 26)
    ctx.textAlign = 'left'
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the PNG'))), 'image/png'),
  )
}
