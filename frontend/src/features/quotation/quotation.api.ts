import { http } from '../../api/http'
import type { ApiSuccess } from '../../types/api'
import type { TransferDemoState } from './inspection-transfer-demo'

export interface QuotationItemInput { itemType: 'PART'|'SERVICE'|'OTHER'; name: string; description?: string; quantity: number; unit: string; unitPrice: number }
export interface CreateQuotationInput { baseQuotationId?: string; diagnosis: string; recommendedSolution: string; laborCost?: number; additionalCost: number; note?: string; items: QuotationItemInput[] }
export interface QuotationItem extends QuotationItemInput { id:string; lineTotal:string; isInspectionFee:boolean }
export interface Quotation { id:string; serviceRequestId:string; version:number; status:'DRAFT'|'PENDING'|'ACCEPTED'|'REJECTED'|'SUPERSEDED'|'CANCELLED'; technicianResponse:string|null; laborCost:string; additionalCost:string; subtotal:string; totalAmount:string; note:string|null; rejectionReason:string|null; validUntil:string|null; diagnostic:{diagnosis:string;recommendedSolution:string}; items:QuotationItem[]; technician:{user:{id:string;fullName:string;avatarUrl:string|null}} }
export async function createQuotation(serviceRequestId:string,input:CreateQuotationInput){return (await http.post<ApiSuccess<Quotation>>(`/service-requests/${serviceRequestId}/quotations`,input)).data.data}
export async function getLatestQuotation(serviceRequestId:string){return (await http.get<ApiSuccess<Quotation>>(`/service-requests/${serviceRequestId}/quotations/latest`)).data.data}
export async function respondQuotation(id:string,decision:'ACCEPTED'|'REJECTED',rejectionReason?:string){return (await http.patch<ApiSuccess<Quotation>>(`/quotations/${id}/respond`,{decision,...(rejectionReason?{rejectionReason}:{})})).data.data}
export interface QuotationHistory { quotations: Quotation[]; events: Array<{id:string;action:string;note:string|null;createdAt:string;metadata:{version?:number;quotationId?:string}|null;changedBy:{fullName:string}|null}> }
export async function getQuotationHistory(id:string){return(await http.get<ApiSuccess<QuotationHistory>>(`/service-requests/${id}/quotations/history`)).data.data}
export async function retainQuotationPrice(id:string,explanation:string){return(await http.post<ApiSuccess<Quotation>>(`/quotations/${id}/retain-price`,{explanation})).data.data}

export interface InspectionSettlement {
  repairPaymentStatus?:'UNPAID'|'PAID'|'NOT_REQUIRED'|null
  repairAmountDue?:string|null
  repairPaymentMethod?:string|null
  repairPaidAt?:string|null
  repairReceiptNote?:string|null
  bankTransfer?: {status:string}|null
  repairDeclinedReason: string | null
  inspectionPaymentStatus: 'UNPAID' | 'PAID' | 'NOT_REQUIRED' | null
  inspectionPaymentMethod?: 'CASH'|'BANK_TRANSFER'|'PAYPAL_SANDBOX'|null
  inspectionAmountDue: string | null
  inspectionPaidAt: string | null
  inspectionCollectedBy: string | null
  inspectionReceiptNote: string | null
  closedAt: string | null
}

export async function declineRepair(id:string,reason:string){return(await http.post('/service-requests/'+id+'/quotations/decline-repair',{reason,confirmed:true})).data.data}
export async function collectInspectionCash(id:string,receiptNote:string){return(await http.post('/service-requests/'+id+'/quotations/inspection-payment/cash',{receiptNote,confirmed:true})).data.data}
export async function getTransferDemo(id:string){return(await http.get<ApiSuccess<TransferDemoState>>(`/service-requests/${id}/quotations/transfer-demo`)).data.data}
export async function updateTransferDemo(id:string,action:'REPORT'|'REJECT'|'CONFIRM'|'RESET',note?:string,transaction?:string){return(await http.post<ApiSuccess<TransferDemoState>>(`/service-requests/${id}/quotations/transfer-demo`,{action,...(note!==undefined?{note}:{}),...(transaction!==undefined?{transaction}:{})})).data.data}
