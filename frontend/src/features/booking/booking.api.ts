import type {AssignmentFields} from '../assignment/assignment.api'
import type { InspectionSettlement } from '../quotation/quotation.api'
import type { TransferDemoState } from '../quotation/inspection-transfer-demo'
import { http } from '../../api/http'
import type { ApiSuccess } from '../../types/api'

export interface Booking {
  scheduleVersion: number
  assignmentSource: string
  id: string
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED'
  scheduledStartAt: string
  scheduledEndAt: string
  responseDeadlineAt: string
  rejectionReason: string | null
  createdAt: string
  serviceRequest: InspectionSettlement & AssignmentFields & {
    transferDemo?: {state:TransferDemoState}|null
    quotations: Array<{id:string;totalAmount:string;technicianResponse:string|null;status:string;rejectionReason:string|null;version:number}>
    id: string
    code: string
    title: string
    inspectionFee: string
    description: string
    preferredStartAt?: string
    preferredEndAt?: string
    status: string
    contactName: string
    contactPhone: string
    addressLine: string
    addressNote: string | null
    ward: string | null
    district: string | null
    city: string
    images: Array<{ id: string; imageUrl: string }>
  }
  technician: {
    id: string
    user: { id: string; fullName: string; avatarUrl: string | null }
  }
}

export async function createBooking(serviceRequestId: string, technicianMatchId: string) {
  return (await http.post<ApiSuccess<Booking>>(`/service-requests/${serviceRequestId}/bookings`, { technicianMatchId })).data.data
}

export async function getBooking(id: string) {
  return (await http.get<ApiSuccess<Booking>>(`/bookings/${id}`)).data.data
}

export interface BookingList {
  items: Booking[]
  pagination: { page: number; pageSize: number; total: number; totalPages: number }
}

export async function listBookings(status?: Booking['status']) {
  return (await http.get<ApiSuccess<BookingList>>('/bookings', { params: { page: 1, pageSize: 50, status } })).data.data
}

export async function respondBooking(id: string, decision: 'ACCEPTED' | 'REJECTED', rejectionReason?: string) {
  return (await http.patch<ApiSuccess<Booking>>(`/bookings/${id}/respond`, { decision, ...(rejectionReason ? { rejectionReason } : {}) })).data.data
}
