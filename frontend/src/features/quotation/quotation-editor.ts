import type { CreateQuotationInput, Quotation, QuotationItemInput } from './quotation.api'

export function quotationEditorValues(quotation: Quotation): CreateQuotationInput {
  const items: QuotationItemInput[] = quotation.items.filter(item => !item.isInspectionFee).map(item => ({
    itemType: item.itemType, name: item.name, description: item.description ?? undefined,
    quantity: Number(item.quantity), unit: item.unit, unitPrice: Number(item.unitPrice),
  }))
  // Older quotations recorded labor separately. Preserve that amount as an editable service.
  if (Number(quotation.laborCost) > 0) items.push({ itemType: 'SERVICE', name: 'Công sửa chữa', quantity: 1, unit: 'lần', unitPrice: Number(quotation.laborCost) })
  return { baseQuotationId: quotation.id, diagnosis: quotation.diagnostic.diagnosis,
    recommendedSolution: quotation.diagnostic.recommendedSolution, additionalCost: Number(quotation.additionalCost),
    note: quotation.note ?? undefined, items }
}
