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
] as const) {
  @ApiProperty({ description: 'Full name of the user who rang up the sale' })
  cashierName: string;
}
export class SalesSummaryDto {
  @ApiProperty({ example: '163.00' })
  totalUsd: string;

  @ApiProperty({ example: '100.00' })
  paidUsd: string;

  @ApiProperty({ example: '63.00' })
  creditUsd: string;

  @ApiProperty({ description: 'Number of sales, voided ones excluded' })
  count: number;
}

class ReceiptItemDto extends OmitType(SaleItem, ['sale', 'product'] as const) {
  @ApiProperty({ description: "The product's current code" })
  productCode: string;
}
class ReceiptPaymentDto extends OmitType(SalePayment, [
  'sale',
  'exchangeRate',
] as const) {}

export class ReceiptDto extends SaleSummaryDto {
  @ApiProperty({ type: String, nullable: true })
  memberName: string | null;

  @ApiProperty({ type: [ReceiptItemDto] })
  items: ReceiptItemDto[];

  @ApiProperty({ type: [ReceiptPaymentDto] })
  payments: ReceiptPaymentDto[];
}
