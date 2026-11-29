import type {AssignmentFields} from '../assignment/assignment.api'
import type { InspectionSettlement } from '../quotation/quotation.api'
import { http } from '../../api/http'
import type { ApiSuccess } from '../../types/api'

export interface DeviceType { id: string; name: string; description: string | null; iconUrl: string | null; inspectionFee: string }
export interface ProblemType { id: string; deviceTypeId: string; name: string; description: string | null; estimatedDurationMinutes: number }
export interface CreateServiceRequestInput {
  deviceTypeId: string; problemTypeId: string; description: string; priority: 'NORMAL' | 'URGENT'
  preferredStartAt: string; preferredEndAt: string; contactName: string; contactPhone: string
  addressLine: string; addressNote?: string; ward?: string; district?: string; city: string; latitude: number; longitude: number
}
export interface ServiceRequest extends CreateServiceRequestInput, InspectionSettlement, AssignmentFields { id: string; code: string; title: string; status: string; transferDemoStatus?:'READY'|'PENDING'|'REJECTED'|'CONFIRMED'|null; inspectionFee: string; cancellationReason:string|null; cancelledAt:string|null; createdAt: string }
export interface ServiceRequestImage { id: string; imageUrl: string; imageType: 'BEFORE_REPAIR'|'DIAGNOSIS'|'AFTER_REPAIR'; createdAt: string }
export interface ServiceRequestList { items: ServiceRequest[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } }

export async function getDeviceTypes() {
  return (await http.get<ApiSuccess<DeviceType[]>>('/catalog/device-types')).data.data
}
export async function getProblemTypes(deviceTypeId: string) {
  return (await http.get<ApiSuccess<ProblemType[]>>(`/catalog/device-types/${deviceTypeId}/problem-types`)).data.data
}
export async function createServiceRequest(input: CreateServiceRequestInput) {
  return (await http.post<ApiSuccess<ServiceRequest>>('/service-requests', input)).data.data
}
export async function uploadServiceRequestImages(id: string, files: File[]) {
  const body = new FormData()
  files.forEach(file => body.append('images', file))
  return (await http.post<ApiSuccess<ServiceRequestImage[]>>(`/service-requests/${id}/images`, body)).data.data
}
export function resolveUploadUrl(imageUrl: string) {
  const apiUrl = new URL(import.meta.env.VITE_API_BASE_URL, window.location.origin)
  return new URL(imageUrl, apiUrl.origin).toString()
}
export async function getServiceRequest(id: string) {
  return (await http.get<ApiSuccess<ServiceRequest>>(`/service-requests/${id}`)).data.data
}
export async function listServiceRequests() {
  return (await http.get<ApiSuccess<ServiceRequestList>>('/service-requests', { params: { page: 1, pageSize: 50 } })).data.data
}
export async function updateWorkStatus(id: string, status: 'TRAVELING' | 'INSPECTING' | 'REPAIRING') {
  return (await http.patch<ApiSuccess<ServiceRequest>>(`/service-requests/${id}/work-status`, { status })).data.data
}
export async function updatePreferredSchedule(id: string, preferredStartAt: string, preferredEndAt: string) {
  return (await http.patch<ApiSuccess<ServiceRequest>>(`/service-requests/${id}/preferred-schedule`, { preferredStartAt, preferredEndAt })).data.data
}
export type UpdateServiceLocationInput = Pick<CreateServiceRequestInput, 'addressLine' | 'addressNote' | 'ward' | 'district' | 'city' | 'latitude' | 'longitude'>
export async function updateServiceLocation(id: string, input: UpdateServiceLocationInput) {
  return (await http.patch<ApiSuccess<ServiceRequest>>(`/service-requests/${id}/location`, input)).data.data
}
export async function cancelServiceRequest(id:string,reason:string){return(await http.patch<ApiSuccess<ServiceRequest>>(`/service-requests/${id}/cancel`,{reason})).data.data}
