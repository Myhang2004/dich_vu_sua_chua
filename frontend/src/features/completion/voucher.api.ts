import {http} from '../../api/http'
import type {ApiSuccess} from '../../types/api'
export interface ReviewVoucher {id:string;code:string;percent:number;status:string;issuedAt:string;expiresAt:string;sourceRequestId:string;scope:string}
export interface VoucherWallet {enabled:boolean;items:ReviewVoucher[]}
export const getVoucherWallet=async(sourceRequestId?:string)=>(await http.get<ApiSuccess<VoucherWallet>>('/vouchers',{params:sourceRequestId?{sourceRequestId}:undefined})).data.data
