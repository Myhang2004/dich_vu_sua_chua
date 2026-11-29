import {http} from '../../api/http'
import type {ApiSuccess} from '../../types/api'
export interface AssignmentFields {assignmentStatus?:'SELECTING_PREFERRED'|'WAITING_PREFERRED'|'OPEN_FOR_CLAIM'|'AUTO_ASSIGNING'|'ASSIGNED'|'NEEDS_ADMIN'|'CANCELLED';serviceStatus?:string;assignmentSource?:'PREFERRED'|'CLAIM'|'AUTO'|'ADMIN'|null;scheduleVersion?:number;autoAssignAt?:string|null;autoAssignLeadHours?:number;assignmentFailureReason?:string|null}
export interface AssignmentFields {isTestRequest?:boolean}
export const assignmentLabels:Record<string,string>={SELECTING_PREFERRED:'Chọn KTV ưu tiên',WAITING_PREFERRED:'Chờ KTV ưu tiên xác nhận',OPEN_FOR_CLAIM:'Đang mở cho KTV phù hợp nhận việc',AUTO_ASSIGNING:'Hệ thống đang tự phân công',ASSIGNED:'Đã phân công KTV',NEEDS_ADMIN:'Cần Admin hỗ trợ phân công',CANCELLED:'Đã vô hiệu hóa phân công'}
export const sourceLabels:Record<string,string>={PREFERRED:'Khách chọn',CLAIM:'KTV chủ động nhận',AUTO:'Hệ thống phân công',ADMIN:'Admin phân công'}
export interface OpenJob{id:string;code:string;title:string;description:string;city:string;district:string|null;preferredStartAt:string;preferredEndAt:string;autoAssignAt:string;scheduleVersion:number;score:number}
export interface NeedsHelp{id:string;code:string;title:string;preferredStartAt:string;scheduleVersion:number;assignmentFailureReason:string|null}
export interface DispatchNotice{id:string;title:string;body:string;createdAt:string;readAt:string|null;serviceRequestId:string}
export async function openJobs(){return(await http.get<ApiSuccess<OpenJob[]>>('/assignment/jobs')).data.data}
export async function claimJob(id:string,scheduleVersion:number){return(await http.post('/assignment/requests/'+id+'/claim',{scheduleVersion})).data.data}
export async function reportUnable(id:string,scheduleVersion:number,reason:string){return(await http.post('/assignment/requests/'+id+'/unable',{scheduleVersion,reason})).data.data}
export async function getAssignmentPolicy(){return(await http.get<ApiSuccess<{autoAssignLeadHours:12|24}>>('/assignment/policy')).data.data}
export async function saveAssignmentPolicy(autoAssignLeadHours:12|24){return(await http.put('/assignment/policy',{autoAssignLeadHours})).data.data}
export async function needsHelp(){return(await http.get<ApiSuccess<NeedsHelp[]>>('/assignment/admin/needs-help')).data.data}
export async function retryAssignment(id:string,scheduleVersion:number,technicianId?:string){return(await http.post('/assignment/requests/'+id+'/retry',{scheduleVersion,technicianId})).data.data}
export async function assignmentCandidates(id:string){return(await http.get<ApiSuccess<Array<{id:string;name:string;score:number}>>>('/assignment/requests/'+id+'/candidates')).data.data}
export async function dispatchNotifications(){return(await http.get<ApiSuccess<DispatchNotice[]>>('/assignment/notifications')).data.data}
export async function readDispatchNotice(id:string){await http.patch('/assignment/notifications/'+id+'/read')}
export function assignmentMeta(request:AssignmentFields){if(request.serviceStatus!=='WAITING_SERVICE'||!request.assignmentStatus)return undefined;return {label:assignmentLabels[request.assignmentStatus]??request.assignmentStatus,color:request.assignmentStatus==='NEEDS_ADMIN'?'volcano':request.assignmentStatus==='ASSIGNED'?'green':'processing'}}
