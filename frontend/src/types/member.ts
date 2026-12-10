import type { IsoDateString, MoneyString, PaginationQuery } from './api'

/** backend: modules/members/entities/member-level.entity.ts (MemberLevel) */
export interface MemberLevel {
  id: string
  name: string
  minTotalSpend: MoneyString
  sortOrder: number
}

/** backend: modules/members/dto/member-response.dto.ts (MemberResponseDto) */
export interface Member {
  id: string
  code: string
  name: string
  phone: string | null
  levelId: string | null
  level: MemberLevel | null
  visitCount: number
  totalSpend: MoneyString
  debtBalance: MoneyString
  createdBy: string | null
  createdAt: IsoDateString
}

/** backend: modules/sales/entities/sale.entity.ts (Sale) */
export interface MemberSale {
  id: string
  receiptNo: string
  total: MoneyString
  paidAmount: MoneyString
  creditAmount: MoneyString
  status: 'COMPLETED' | 'VOIDED'
  createdAt: IsoDateString
}

/** backend: modules/debts/entities/debt-payment.entity.ts (DebtPayment) */
export interface MemberDebtPayment {
  id: string
  method: 'CASH' | 'KHQR' | 'BANK'
  currency: 'USD' | 'KHR'
  amount: MoneyString
  amountUsd: MoneyString
  note: string | null
  createdAt: IsoDateString
}

/** backend: modules/members/dto/member-response.dto.ts (MemberDetailResponseDto) */
export interface MemberDetail extends Member {
  sales: MemberSale[]
  debtPayments: MemberDebtPayment[]
}

/** backend: common/dto/pagination.dto.ts (PaginationQueryDto) */
export type MemberQuery = PaginationQuery

/** backend: modules/members/dto/member.dto.ts (CreateMemberDto) */
export interface CreateMemberRequest {
  name: string
  phone?: string
}

/** backend: modules/members/dto/member.dto.ts (UpdateMemberDto) */
export interface UpdateMemberRequest {
  name?: string
  phone?: string
}

/** backend: modules/members/dto/member-level.dto.ts (UpdateMemberLevelDto) */
export interface UpdateMemberLevelRequest {
  minTotalSpend: MoneyString
}
