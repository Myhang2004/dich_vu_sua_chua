import { http } from '../../api/http'
import type { ApiSuccess } from '../../types/api'
export interface AdminDashboardData {
  statistics: { customers:number;technicians:number;pendingTechnicians:number;activeRequests:number;completedRequests:number;deviceTypes:number }
  recentRequests: Array<{ id:string;code:string;title:string;status:string;priority:'NORMAL'|'URGENT';createdAt:string;customerName:string;technicianName:string|null }>
}
export async function getAdminDashboard(){return(await http.get<ApiSuccess<AdminDashboardData>>('/admin/dashboard')).data.data}
export type TechnicianApprovalStatus='PENDING'|'APPROVED'|'REJECTED'
export interface AdminTechnician{ id:string;userId:string;bio:string|null;experienceYears:number;approvalStatus:TechnicianApprovalStatus;workingStatus:string;serviceRadiusKm:string;averageRating:string;reviewCount:number;completedJobCount:number;createdAt:string;user:{fullName:string;email:string;phone:string|null;status:string};skills:Array<{proficiencyLevel:string;experienceYears:number;isVerified:boolean;skill:{id:string;name:string}}> }
export interface TechnicianListData{items:AdminTechnician[];pagination:{page:number;pageSize:number;total:number;totalPages:number}}
export async function listAdminTechnicians(params:{search?:string;status?:TechnicianApprovalStatus;page:number;pageSize:number}){return(await http.get<ApiSuccess<TechnicianListData>>('/admin/technicians',{params})).data.data}
export async function updateTechnicianApproval(userId:string,status:'APPROVED'|'REJECTED'){return(await http.patch<ApiSuccess<AdminTechnician>>(`/admin/technicians/${userId}/approval`,{status})).data.data}
export interface AdminTechnicianDetail extends AdminTechnician{user:AdminTechnician['user']&{avatarUrl:string|null;createdAt:string;lastLoginAt:string|null};schedules:Array<{id:string;dayOfWeek:number;startTime:string;endTime:string}>}
export async function getAdminTechnician(userId:string){return(await http.get<ApiSuccess<AdminTechnicianDetail>>(`/admin/technicians/${userId}`)).data.data}
export async function updateTechnicianAccountStatus(userId:string,status:'ACTIVE'|'BLOCKED'){return(await http.patch<ApiSuccess<AdminTechnician['user']>>(`/admin/technicians/${userId}/account-status`,{status})).data.data}
export type CustomerAccountStatus='ACTIVE'|'BLOCKED'|'INACTIVE'
export interface AdminCustomer{id:string;fullName:string;email:string;phone:string|null;status:CustomerAccountStatus;emailVerifiedAt:string|null;lastLoginAt:string|null;createdAt:string;latestRequestStatus:string|null;_count:{serviceRequests:number}}
export interface CustomerListData{items:AdminCustomer[];pagination:{page:number;pageSize:number;total:number;totalPages:number}}
export async function listAdminCustomers(params:{search?:string;status?:CustomerAccountStatus;page:number;pageSize:number}){return(await http.get<ApiSuccess<CustomerListData>>('/admin/users',{params})).data.data}
export async function updateCustomerAccountStatus(userId:string,status:'ACTIVE'|'BLOCKED'){return(await http.patch<ApiSuccess<AdminCustomer>>(`/admin/users/${userId}/account-status`,{status})).data.data}
export interface AdminCustomerDetail extends Omit<AdminCustomer,'latestRequestStatus'>{avatarUrl:string|null;updatedAt:string;statistics:{totalRequests:number;activeRequests:number;completedRequests:number;cancelledRequests:number;reviews:number};serviceRequests:Array<{id:string;code:string;title:string;status:string;priority:'NORMAL'|'URGENT';createdAt:string;completedAt:string|null;deviceType:{name:string};assignedTechnician:{fullName:string}|null;review:{rating:number;comment:string|null;createdAt:string}|null}>}
export async function getAdminCustomer(userId:string){return(await http.get<ApiSuccess<AdminCustomerDetail>>(`/admin/users/${userId}`)).data.data}
export interface AdminProblemType{id:string;deviceTypeId:string;name:string;description:string|null;estimatedDurationMinutes:number;isActive:boolean;_count:{serviceRequests:number};requiredSkills:Array<{id:string;name:string}>}
export interface AdminSkill{id:string;name:string;description:string|null}
export interface AdminDeviceType{id:string;name:string;description:string|null;iconUrl:string|null;isActive:boolean;createdAt:string;_count:{serviceRequests:number};problemTypes:AdminProblemType[]}
export async function getAdminCatalog(){return(await http.get<ApiSuccess<AdminDeviceType[]>>('/admin/catalog')).data.data}
export async function getAdminSkills(){return(await http.get<ApiSuccess<AdminSkill[]>>('/skills')).data.data}
export async function createAdminDeviceType(input:{name:string;description?:string}){return(await http.post<ApiSuccess<AdminDeviceType>>('/admin/catalog/device-types',input)).data.data}
export async function updateAdminDeviceType(id:string,input:{name?:string;description?:string|null;isActive?:boolean}){return(await http.patch<ApiSuccess<AdminDeviceType>>(`/admin/catalog/device-types/${id}`,input)).data.data}
export async function createAdminProblemType(input:{deviceTypeId:string;name:string;description?:string;estimatedDurationMinutes:number;requiredSkillIds:string[]}){return(await http.post<ApiSuccess<AdminProblemType>>('/admin/catalog/problem-types',input)).data.data}
export async function updateAdminProblemType(id:string,input:{name?:string;description?:string|null;estimatedDurationMinutes?:number;isActive?:boolean;requiredSkillIds?:string[]}){return(await http.patch<ApiSuccess<AdminProblemType>>(`/admin/catalog/problem-types/${id}`,input)).data.data}
