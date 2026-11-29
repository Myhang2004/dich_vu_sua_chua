import {http} from '../../api/http';
import type {ApiSuccess} from '../../types/api';
export interface AiStatus {enabled:boolean;persistence:boolean;maxImages?:number;maxImageBytes?:number}
export interface AiUsage {dailyLimit:number;used:number;remaining:number;resetAt:string;timezone:string}
export interface AiResult {
 id:string;status:'RESERVED'|'RUNNING'|'SUCCEEDED'|'FAILED'|'EXPIRED';persisted:boolean;model:string;deviceTypeId:string;createdAt:string;expiresAt:string;contentExpired:boolean;
 deviceMatch?:'MATCH'|'MISMATCH'|'UNCLEAR';observations?:string[];suggestions?:Array<{problemTypeId:string;name:string;explanation:string}>;questions?:string[];limitation?:string;notice:string;errorCode:string|null;
}
export async function getAiStatus(signal?:AbortSignal){return (await http.get<ApiSuccess<AiStatus>>('/incident-ai/status',{signal})).data.data;}
export async function getAiUsage(signal?:AbortSignal){return (await http.get<ApiSuccess<AiUsage>>('/incident-ai/usage',{signal})).data.data;}
export async function getAiAnalysis(id:string,signal?:AbortSignal){return (await http.get<ApiSuccess<AiResult>>(`/incident-ai/analyses/${encodeURIComponent(id)}`,{signal})).data.data;}
export async function analyzeIncident(input:{deviceTypeId:string;description:string;images:File[]},idempotencyKey:string,signal?:AbortSignal){
 const body=new FormData();body.set('deviceTypeId',input.deviceTypeId);body.set('description',input.description);input.images.forEach(file=>body.append('images',file));
 return (await http.post<ApiSuccess<AiResult>>('/incident-ai/analyses',body,{headers:{'Idempotency-Key':idempotencyKey},timeout:45000,signal})).data.data;
}
