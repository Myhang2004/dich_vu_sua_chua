import {http} from '../../api/http';
import type {ApiSuccess} from '../../types/api';
import type {AiResult} from '../service-request/incident-ai.api';
export interface AiSettings {configured:boolean;version:number;enabled:boolean;freeTierConfirmed:boolean;model:string;fallbackEnabled:boolean;userDailyLimit:number;userMinuteLimit:number;globalDailyLimit:number;globalConcurrency:number;updatedAt:string|null}
export interface AiSettingsChange {expectedVersion:number;enabled:boolean;freeTierConfirmed:boolean;userDailyLimit:number;userMinuteLimit:number;globalDailyLimit:number;globalConcurrency:number;reason:string}
export interface AiSummary {id:string;customerId:string;deviceTypeId:string;status:AiResult['status'];requestedModel:string;returnedModel:string|null;errorCode:string|null;createdAt:string;finishedAt:string|null;expiresAt:string}
export interface AiList {items:AiSummary[];total:number;page:number;pageSize:number}
export interface AiOverview {date:string;timezone:string;globalDailyLimit:number;used:number;active:number;statusCounts:Record<string,number>}
export type AiDetail=AiSummary&AiResult&{description:string|null;promptVersion:string;settingsVersion:number};
export async function getAdminAiSettings(signal?:AbortSignal){return (await http.get<ApiSuccess<AiSettings>>('/admin/incident-ai/settings',{signal})).data.data;}
export async function updateAdminAiSettings(input:AiSettingsChange){return (await http.patch<ApiSuccess<AiSettings>>('/admin/incident-ai/settings',input)).data.data;}
export async function getAdminAiOverview(signal?:AbortSignal){return (await http.get<ApiSuccess<AiOverview>>('/admin/incident-ai/overview',{signal})).data.data;}
export async function getAdminAiList(params:{page:number;pageSize:number;status?:string},signal?:AbortSignal){return (await http.get<ApiSuccess<AiList>>('/admin/incident-ai/analyses',{params,signal})).data.data;}
export async function getAdminAiDetail(id:string){return (await http.get<ApiSuccess<AiDetail>>(`/admin/incident-ai/analyses/${encodeURIComponent(id)}`)).data.data;}
