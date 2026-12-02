import { http } from '../../api/http'
import type { ApiSuccess, SessionData } from '../../types/api'
export interface LoginInput { email: string; password: string }
export interface RegisterInput { accountType: 'CUSTOMER'; fullName: string; email: string; phone?: string; password: string; passwordConfirmation: string }
export interface RegisterTechnicianInput { accountType: 'TECHNICIAN'; fullName: string; email: string; phone?: string; password: string; passwordConfirmation: string; bio?: string; experienceYears: number; serviceRadiusKm: number; baseLatitude: number; baseLongitude: number; baseAddressLine: string; baseWard: string; baseDistrict: string; baseCity: string; skillIds: string[]; workingDays: number[]; workStartTime: string; workEndTime: string }
export type RegistrationInput = RegisterInput | RegisterTechnicianInput
export async function login(input: LoginInput) { return (await http.post<ApiSuccess<SessionData>>('/auth/login', input)).data.data }
export async function register(input: RegistrationInput) {
  const { accountType, ...values } = input
  const body = { ...values, phone: values.phone?.trim() || undefined, ...('bio' in values ? { bio: values.bio?.trim() || undefined } : {}) }
  return (await http.post<ApiSuccess<SessionData>>(accountType === 'TECHNICIAN' ? '/auth/register/technician' : '/auth/register', body)).data.data
}
export async function listRegistrationSkills() { return (await http.get<ApiSuccess<Array<{id:string;name:string}>>>('/skills')).data.data }
export async function refresh() { return (await http.post<ApiSuccess<SessionData>>('/auth/refresh')).data.data }
export async function logout() { await http.post('/auth/logout') }
export async function forgotPassword(email: string) {
  return (await http.post<ApiSuccess<{ message: string }>>('/auth/forgot-password', { email })).data.data
}
export async function resetPassword(input: { token: string; password: string; passwordConfirmation: string }) {
  return (await http.post<ApiSuccess<{ message: string }>>('/auth/reset-password', input)).data.data
}

// React StrictMode có thể mount effect hai lần trong development. Dùng chung một
// request để refresh-token rotation không hiểu nhầm request thứ hai là token reuse.
let restorePromise: Promise<SessionData> | null = null
export function restoreSession() { restorePromise ??= refresh(); return restorePromise }
