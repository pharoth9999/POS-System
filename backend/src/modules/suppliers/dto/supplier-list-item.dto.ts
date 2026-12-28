import { ApiProperty } from '@nestjs/swagger';
import { Supplier } from '../entities/supplier.entity.js';

/** A row of GET /suppliers: the supplier plus how many purchases name it. */
export class SupplierListItemDto extends Supplier {
  @ApiProperty({
    example: 3,
    description:
      'Purchases that name this supplier. Delete is only allowed at 0.',
  })
  purchaseCount: number;
}
