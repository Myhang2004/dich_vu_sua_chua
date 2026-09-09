import { http } from '../../api/http'
import type { ApiSuccess, SessionData } from '../../types/api'
export interface LoginInput { email: string; password: string }
export interface RegisterInput { fullName: string; email: string; phone?: string; password: string; passwordConfirmation: string }
export async function login(input: LoginInput) { return (await http.post<ApiSuccess<SessionData>>('/auth/login', input)).data.data }
export async function register(input: RegisterInput) { return (await http.post<ApiSuccess<SessionData>>('/auth/register', input)).data.data }
export async function refresh() { return (await http.post<ApiSuccess<SessionData>>('/auth/refresh')).data.data }
export async function logout() { await http.post('/auth/logout') }

// React StrictMode có thể mount effect hai lần trong development. Dùng chung một
// request để refresh-token rotation không hiểu nhầm request thứ hai là token reuse.
let restorePromise: Promise<SessionData> | null = null
export function restoreSession() { restorePromise ??= refresh(); return restorePromise }
