import { http } from '../../api/http'
import type { ApiSuccess } from '../../types/api'

export interface TechnicianProfile {
  user?: {avatarUrl:string|null}
  id:string; approvalStatus:'PENDING'|'APPROVED'|'REJECTED'; workingStatus:'AVAILABLE'|'BUSY'|'OFFLINE'
  experienceYears:number; serviceRadiusKm:string; baseAddressLine:string|null; baseWard:string|null; baseDistrict:string|null; baseCity:string|null
}
export async function getMyTechnicianProfile(){return(await http.get<ApiSuccess<TechnicianProfile>>('/technicians/me')).data.data}
