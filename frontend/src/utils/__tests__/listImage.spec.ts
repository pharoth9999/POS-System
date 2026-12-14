import { afterEach, describe, expect, it, vi } from 'vitest'

import { type ListImage, listImageHeight, renderListImage } from '@/utils/listImage'

const IMAGE: ListImage = {
  title: 'Transfer No. 4',
  subtitle: 'Warehouse A → Warehouse B',
  meta: ['Requested by Administrator · 11/12/2026'],
  columns: [
    { label: 'Product', width: 0.7 },
    { label: 'Requested', width: 0.3, align: 'right', bold: true },
  ],
  rows: [
    ['ម៉ាស៊ីនទឹកក្រឡុក', '2'],
    ['ចង្ក្រានហ្គាស', '1'],
  ],
  footer: 'Total: 2 items • 3 units',
}

describe('renderListImage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('draws every text on a canvas as tall as its content and returns a PNG', async () => {
    const texts: string[] = []
    const ctx = {
      textAlign: 'left',
      scale: vi.fn<() => void>(),
      fillRect: vi.fn<() => void>(),
      fillText: vi.fn<(text: string, x: number) => void>((text) => texts.push(text)),
      measureText: vi.fn<(text: string) => { width: number }>((text) => ({ width: text.length * 8 })),
    }
    const aligns: string[] = []
    ctx.fillText.mockImplementation((text) => {
      texts.push(text)
      aligns.push(ctx.textAlign)
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
    let size: [number, number] = [0, 0]
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done, type) {
      size = [this.width, this.height]
      done(new Blob(['png'], { type }))
    })

    const blob = await renderListImage(IMAGE)
    expect(blob.type).toBe('image/png')
    // A4 portrait (210 × 297) at 96 dpi, drawn at 2×.
    expect(size).toEqual([794 * 2, 1123 * 2])
    expect(texts).toEqual([
      IMAGE.title,
      IMAGE.subtitle,
      IMAGE.meta![0],
      'Product',
      'Requested',
      'ម៉ាស៊ីនទឹកក្រឡុក',
      '2',
      'ចង្ក្រានហ្គាស',
      '1',
      IMAGE.footer,
    ])
    // The title is centred on the page.
    expect(aligns[0]).toBe('center')
    expect(ctx.fillText.mock.calls[0]![1]).toBe(794 / 2)
  })

  it('grows past one A4 page only when the list is longer', () => {
    expect(listImageHeight(IMAGE)).toBe(1123)
    const long = { ...IMAGE, rows: Array.from({ length: 40 }, (_, i) => [`P${i}`, '1']) }
    expect(listImageHeight(long)).toBeGreaterThan(1123)
  })

  it('cuts text that does not fit with an ellipsis', async () => {
    const texts: string[] = []
    const ctx = {
      scale: vi.fn<() => void>(),
      fillRect: vi.fn<() => void>(),
      fillText: vi.fn<(text: string) => void>((text) => texts.push(text)),
      measureText: vi.fn<(text: string) => { width: number }>((text) => ({ width: text.length * 8 })),
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) => done(new Blob([''], { type })))

    await renderListImage({ ...IMAGE, rows: [['x'.repeat(200), '1']] })
    const cell = texts.find((text) => text.startsWith('xxx'))!
    expect(cell.endsWith('…')).toBe(true)
    expect(cell.length).toBeLessThan(200)
  })
})
