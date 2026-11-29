import {http} from '../../api/http'
import type {ApiSuccess} from '../../types/api'
export interface BankTransfer{status:'READY'|'PENDING'|'REJECTED'|'CONFIRMED'|'CANCELLED';id:string;amount:string;reference:string;bankName:string;accountName:string;accountNumber:string;reportVersion:number;customerNote:string|null;reviewNote:string|null;transactionId:string|null;reportedAt:string|null;reviewedAt:string|null;qrUrl:string}
export interface BankState{configured:boolean;purpose?:'REPAIR'|'INSPECTION';amount?:string|null;paymentStatus:string|null;method:string|null;transfer:BankTransfer|null}
export const getBankTransfer=async(id:string)=>(await http.get<ApiSuccess<BankState>>(`/service-requests/${id}/quotations/inspection-payment/bank`)).data.data
export const actBankTransfer=async(id:string,body:Record<string,unknown>)=>(await http.post<ApiSuccess<BankState>>(`/service-requests/${id}/quotations/inspection-payment/bank`,body)).data.data
export interface PendingBankTransfer{serviceRequestId:string;amount:string;reportedAt:string;serviceRequest:{code:string;title:string}}
export const pendingBankTransfers=async()=>(await http.get<ApiSuccess<PendingBankTransfer[]>>('/admin/inspection-transfers')).data.data
