import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { useToast } from '@/composables/useToast'
import { useSettingsStore } from '@/stores/settingsStore'
import type { QuantityString, Transfer, TransferLine } from '@/types'
import { saveFile } from '@/utils/download'
import { formatDate } from '@/utils/formatDate'
import { renderListImage } from '@/utils/listImage'
import { formatQuantity, stockLabel, sumQuantities, unitLabel } from '@/utils/quantity'
import { transferCode } from '@/utils/transferRules'

/**
 * What the transfer window and the transfer page share: who did each step and when, the unit after a
 * quantity, and "Save as image".
 */
export function useTransferDetail() {
  const { t } = useI18n()
  const settings = useSettingsStore()
  const toast = useToast()

  /** "Requested by Administrator · 12/11/2026, 09:56 PM", one per step that happened. */
  function steps(transfer: Transfer): { key: string; text: string }[] {
    const when = (value: string | null) =>
      value ? formatDate(value, 'datetime', settings.intlLocale) : ''
    return [
      {
        key: transfer.lines.some((l) => l.qtyRequested !== null) ? 'requestedBy' : 'createdBy',
        user: transfer.createdByUser,
        at: when(transfer.createdAt),
      },
      { key: 'sentBy', user: transfer.sentByUser, at: when(transfer.sentAt) },
      { key: 'receivedBy', user: transfer.receivedByUser, at: when(transfer.receivedAt) },
      { key: 'cancelledBy', user: transfer.cancelledByUser, at: when(transfer.cancelledAt) },
    ]
      .filter((step) => step.user)
      .map((step) => ({
        key: step.key,
        text: `${t(`transfers.detail.${step.key}`, { name: step.user!.fullName })} · ${step.at}`,
      }))
  }

  /** The amount to show per line before receipt: requested, or sent for a direct send. */
  function lineAmounts(transfer: Transfer): QuantityString[] {
    const requested = transfer.lines.some((line) => line.qtyRequested !== null)
    return transfer.lines.map((line) => (requested ? line.qtyRequested : line.qtySent) ?? '0')
  }

  /** The unit after `amount()`; '' when the amount already names its units ("3 Case + 21 Can"). */
  const unit = (line: TransferLine) =>
    line.miniPerUnit ? '' : unitLabel(line.product.unit, settings.locale)
  const amount = (line: TransferLine, quantity: QuantityString | null) =>
    stockLabel(quantity, { ...line.product, miniPerUnit: line.miniPerUnit }, settings.locale)

  /**
   * Saves the product list as a PNG (e.g. to send to the warehouse in a chat): the route, who and
   * when, then each product with the requested amount (the sent amount for a direct send) and the total.
   */
  const exporting = ref(false)
  async function exportPng(transfer: Transfer) {
    if (exporting.value) return
    exporting.value = true
    try {
      const amounts = lineAmounts(transfer)
      const blob = await renderListImage({
        title: transferCode(transfer),
        subtitle: t('transfers.routeLabel', {
          from: transfer.fromLocation.name,
          to: transfer.toLocation.name,
        }),
        meta: [...steps(transfer).map((step) => step.text), ...(transfer.note ? [transfer.note] : [])],
        columns: [
          { label: t('transfers.detail.no'), width: 0.08 },
          { label: t('transfers.columns.product'), width: 0.5 },
          { label: t('transfers.detail.code'), width: 0.24 },
          { label: t('transfers.detail.quantity'), width: 0.18, align: 'right', bold: true },
        ],
        rows: transfer.lines.map((line, index) => [
          String(index + 1),
          line.product.nameKm,
          line.product.code,
          `${amount(line, amounts[index]!)} ${unit(line)}`.trim(),
        ]),
        footer: t('transfers.create.summary', {
          lines: transfer.lines.length,
          units: formatQuantity(sumQuantities(amounts)),
        }),
      })
      saveFile(blob, `${transferCode(transfer)}.png`)
    } catch {
      toast.error(t('transfers.detail.exportError'))
    } finally {
      exporting.value = false
    }
  }

  return { steps, unit, amount, lineAmounts, exporting, exportPng }
}
