import { ApiProperty, OmitType } from '@nestjs/swagger';
import { DebtPayment } from '../../debts/entities/debt-payment.entity.js';
import { Sale } from '../../sales/entities/sale.entity.js';
import { MemberLevel } from '../entities/member-level.entity.js';
import { Member } from '../entities/member.entity.js';

/** A member row as returned by list, create, update, and status endpoints. */
export class MemberResponseDto extends OmitType(Member, [
  'level',
  'createdByUser',
  'sales',
  'debtPayments',
] as const) {
  @ApiProperty({ type: () => MemberLevel, nullable: true })
  level: MemberLevel | null;
}

/** Member details including recent sales and debt payment history. */
export class MemberDetailResponseDto extends MemberResponseDto {
  @ApiProperty({ type: () => [Sale] })
  sales: Sale[];

  @ApiProperty({ type: () => [DebtPayment] })
  debtPayments: DebtPayment[];
}
