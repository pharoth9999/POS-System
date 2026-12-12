import { ApiProperty, OmitType } from '@nestjs/swagger';
import { SaleItem } from '../entities/sale-item.entity.js';
import { SalePayment } from '../entities/sale-payment.entity.js';
import { Sale } from '../entities/sale.entity.js';

export class SaleSummaryDto extends OmitType(Sale, [
  'location',
  'cashier',
  'member',
  'exchangeRate',
  'voidedByUser',
  'items',
  'payments',
] as const) {}
class ReceiptItemDto extends OmitType(SaleItem, ['sale', 'product'] as const) {}
class ReceiptPaymentDto extends OmitType(SalePayment, [
  'sale',
  'exchangeRate',
] as const) {}

export class ReceiptDto extends SaleSummaryDto {
  @ApiProperty({ type: [ReceiptItemDto] })
  items: ReceiptItemDto[];

  @ApiProperty({ type: [ReceiptPaymentDto] })
  payments: ReceiptPaymentDto[];
}
