import { http } from '../../api/http'
import type { ApiSuccess } from '../../types/api'

export interface QuotationItemInput { itemType: 'PART'|'SERVICE'|'OTHER'; name: string; description?: string; quantity: number; unit: string; unitPrice: number }
export interface CreateQuotationInput { diagnosis: string; recommendedSolution: string; laborCost: number; additionalCost: number; note?: string; items: QuotationItemInput[] }
export interface QuotationItem extends QuotationItemInput { id:string; lineTotal:string }
export interface Quotation { id:string; serviceRequestId:string; version:number; status:'DRAFT'|'PENDING'|'ACCEPTED'|'REJECTED'|'SUPERSEDED'|'CANCELLED'; laborCost:string; additionalCost:string; subtotal:string; totalAmount:string; note:string|null; rejectionReason:string|null; validUntil:string|null; diagnostic:{diagnosis:string;recommendedSolution:string}; items:QuotationItem[]; technician:{user:{id:string;fullName:string;avatarUrl:string|null}} }
export async function createQuotation(serviceRequestId:string,input:CreateQuotationInput){return (await http.post<ApiSuccess<Quotation>>(`/service-requests/${serviceRequestId}/quotations`,input)).data.data}
export async function getLatestQuotation(serviceRequestId:string){return (await http.get<ApiSuccess<Quotation>>(`/service-requests/${serviceRequestId}/quotations/latest`)).data.data}
export async function respondQuotation(id:string,decision:'ACCEPTED'|'REJECTED',rejectionReason?:string){return (await http.patch<ApiSuccess<Quotation>>(`/quotations/${id}/respond`,{decision,...(rejectionReason?{rejectionReason}:{})})).data.data}
