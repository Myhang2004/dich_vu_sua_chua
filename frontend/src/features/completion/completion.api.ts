import{http}from'../../api/http';import type{ApiSuccess}from'../../types/api';
export interface RepairCompletion{id:string;serviceRequestId:string;workPerformed:string;completionNote:string|null;warrantyDays:number;warrantyEndAt:string|null;technicianCompletedAt:string;customerConfirmedAt:string|null;customerFeedback:string|null}
export interface SubmitCompletionInput{workPerformed:string;completionNote?:string;warrantyDays:number}
export interface ReviewInput{rating:number;punctualityRating?:number;qualityRating?:number;attitudeRating?:number;comment?:string}
export interface Review extends ReviewInput{id:string;serviceRequestId:string;createdAt:string}
export async function submitCompletion(id:string,input:SubmitCompletionInput){return(await http.post<ApiSuccess<RepairCompletion>>(`/service-requests/${id}/completion`,input)).data.data}
export async function getCompletion(id:string){return(await http.get<ApiSuccess<RepairCompletion>>(`/service-requests/${id}/completion`)).data.data}
export async function confirmCompletion(id:string,customerFeedback?:string){return(await http.patch<ApiSuccess<RepairCompletion>>(`/service-requests/${id}/completion/confirm`,{...(customerFeedback?{customerFeedback}:{})})).data.data}
export async function createReview(id:string,input:ReviewInput){return(await http.post<ApiSuccess<unknown>>(`/service-requests/${id}/reviews`,input)).data.data}
export async function getMyReview(id:string){return(await http.get<ApiSuccess<Review|null>>(`/service-requests/${id}/reviews/mine`)).data.data}
