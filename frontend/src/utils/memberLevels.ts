import type { MemberLevel, MoneyString } from '@/types'
import { money, toMoneyString } from '@/utils/money'
import { moneyString, required, validate } from '@/utils/validators'

export type MemberLevelFieldError =
  | { key: 'validation.required' | 'validation.money' }
  | { key: 'settings.memberLevels.orderError'; previous: MemberLevel; amount: MoneyString }

export interface MemberLevelUpdate {
  id: string
  minTotalSpend: MoneyString
}

/** Validates required money strings and strictly ascending tier order (Silver < Gold < Diamond). */
export function validateMemberLevelDrafts(
  levels: ReadonlyArray<MemberLevel>,
  drafts: Readonly<Record<string, string>>,
): Record<string, MemberLevelFieldError> {
  const errors: Record<string, MemberLevelFieldError> = {}
  const parsed: Array<{ level: MemberLevel; value: string }> = []

  for (const level of levels) {
    const value = (drafts[level.id] ?? '').trim()
    const formatError = validate(value, required, moneyString)
    if (formatError === 'validation.required' || formatError === 'validation.money') {
      errors[level.id] = { key: formatError }
    } else {
      parsed.push({ level, value })
    }
  }

  if (Object.keys(errors).length > 0) return errors

  for (let i = 1; i < parsed.length; i++) {
    const prev = parsed[i - 1]!
    const curr = parsed[i]!
    if (!money(curr.value).gt(prev.value)) {
      errors[curr.level.id] = {
        key: 'settings.memberLevels.orderError',
        previous: prev.level,
        amount: toMoneyString(prev.value),
      }
    }
  }

  return errors
}

/** Returns true when any draft threshold differs numerically or wasn't saved cleanly yet. */
export function hasMemberLevelChanges(
  levels: ReadonlyArray<MemberLevel>,
  drafts: Readonly<Record<string, string>>,
): boolean {
  return levels.some((level) => {
    const raw = (drafts[level.id] ?? '').trim()
    if (!raw || moneyString(raw)) return raw !== level.minTotalSpend
    return !money(raw).eq(level.minTotalSpend)
  })
}

/**
 * Sequences PATCH updates so decreases run low-to-high and increases run
 * high-to-low, preserving strict ascending order after every individual PATCH.
 */
export function planMemberLevelUpdates(
  levels: ReadonlyArray<MemberLevel>,
  drafts: Readonly<Record<string, string>>,
): MemberLevelUpdate[] {
  const ordered = [...levels].sort((a, b) => a.sortOrder - b.sortOrder)
  const decreases: MemberLevelUpdate[] = []
  const increases: MemberLevelUpdate[] = []

  for (const level of ordered) {
    const nextSpend = toMoneyString((drafts[level.id] ?? '').trim())
    const cmp = money(nextSpend).cmp(level.minTotalSpend)
    if (cmp < 0) decreases.push({ id: level.id, minTotalSpend: nextSpend })
    else if (cmp > 0) increases.push({ id: level.id, minTotalSpend: nextSpend })
  }

  return [...decreases, ...increases.reverse()]
}
