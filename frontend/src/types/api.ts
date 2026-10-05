export type UserRole = 'CUSTOMER' | 'TECHNICIAN' | 'ADMIN'
export interface AuthUser { id: string; fullName: string; email: string; phone: string | null; role: UserRole }
export interface SessionData { accessToken: string; user: AuthUser }
export interface ApiSuccess<T> { success: true; data: T }
export interface ApiFailure { success: false; error: { code: string; message: string; details?: unknown; requestId?: string } }
