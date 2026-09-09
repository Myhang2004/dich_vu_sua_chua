import { http } from '../../api/http'
import type { ApiSuccess } from '../../types/api'

export interface DeviceType { id: string; name: string; description: string | null; iconUrl: string | null }
export interface ProblemType { id: string; deviceTypeId: string; name: string; description: string | null; estimatedDurationMinutes: number }
export interface CreateServiceRequestInput {
  deviceTypeId: string; problemTypeId: string; title: string; description: string; priority: 'NORMAL' | 'URGENT'
  preferredStartAt: string; preferredEndAt: string; contactName: string; contactPhone: string
  addressLine: string; ward?: string; district?: string; city: string; latitude: number; longitude: number
}
export interface ServiceRequest extends CreateServiceRequestInput { id: string; code: string; status: string; createdAt: string }

export async function getDeviceTypes() {
  return (await http.get<ApiSuccess<DeviceType[]>>('/catalog/device-types')).data.data
}
export async function getProblemTypes(deviceTypeId: string) {
  return (await http.get<ApiSuccess<ProblemType[]>>(`/catalog/device-types/${deviceTypeId}/problem-types`)).data.data
}
export async function createServiceRequest(input: CreateServiceRequestInput) {
  return (await http.post<ApiSuccess<ServiceRequest>>('/service-requests', input)).data.data
}
