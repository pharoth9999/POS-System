import { toCsv } from '../../common/csv.js';
import { toXlsx, type XlsxCell } from '../../common/xlsx.js';
import type { ExportFormat } from './dto/product.dto.js';
import type { ProductImageUrlsDto } from './dto/product-response.dto.js';
import type { Product } from './entities/product.entity.js';

/**
 * Export columns. All but `is_active` and `image_url` are the CSV import's columns with the same meaning, so an
 * exported file can be imported into another database (`npm run import:products`).
 * `is_active` and `image_url` are export-only; the import ignores them.
 */
export const PRODUCT_EXPORT_COLUMNS = [
  'code',
  'name_km',
  'name_en',
  'category',
  'unit',
  'buy_price',
  'sell_price',
  'is_active',
  'image_url',
  'mini_unit',
  'mini_per_unit',
  'mini_sell_price',
] as const;
const WIDTHS = [18, 36, 36, 20, 12, 11, 11, 10, 60, 12, 13, 14];

export interface ProductExportFile {
  body: Buffer;
  contentType: string;
  fileName: string;
}

/** Today in Cambodia, `2026-12-04`, for the file name. */
const phnomPenhDate = (now: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh' }).format(now);

/** Products must be loaded with category and unit. Category and unit are given by Khmer name. */
export function toProductExport(
  products: Array<Product & ProductImageUrlsDto>,
  format: ExportFormat,
  now: Date,
): ProductExportFile {
  const fileName = `products-${phnomPenhDate(now)}.${format}`;
  const row = (p: Product & ProductImageUrlsDto) => ({
    text: [p.code, p.nameKm, p.nameEn ?? '', p.category.nameKm, p.unit.nameKm],
    prices: [p.buyPrice, p.sellPrice],
    isActive: p.isActive,
    imageUrl: p.imageUrl ?? '',
    miniUnit: p.miniUnit?.nameKm ?? '',
    miniPerUnit: p.miniPerUnit === null ? '' : String(p.miniPerUnit),
    miniSellPrice: p.miniSellPrice,
  });

  if (format === 'csv') {
    const rows = products
      .map(row)
      .map((r) => [
        ...r.text,
        ...r.prices,
        String(r.isActive),
        r.imageUrl,
        r.miniUnit,
        r.miniPerUnit,
        r.miniSellPrice ?? '',
      ]);
    return {
      body: Buffer.from(toCsv([[...PRODUCT_EXPORT_COLUMNS], ...rows]), 'utf8'),
      contentType: 'text/csv; charset=utf-8',
      fileName,
    };
  }

  const rows = products
    .map(row)
    .map((r): XlsxCell[] => [
      ...r.text,
      ...r.prices.map((decimal) => ({ decimal })),
      r.isActive,
      r.imageUrl,
      r.miniUnit,
      r.miniPerUnit,
      r.miniSellPrice === null ? '' : { decimal: r.miniSellPrice },
    ]);
  return {
    body: toXlsx({
      name: 'Products',
      header: [...PRODUCT_EXPORT_COLUMNS],
      rows,
      widths: WIDTHS,
    }),
    contentType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    fileName,
  };
}
