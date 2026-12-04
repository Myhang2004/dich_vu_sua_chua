import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'
import type { ApiFailure, ApiSuccess, SessionData } from '../types/api'

const baseURL = import.meta.env.VITE_API_BASE_URL
if (!baseURL) throw new Error('Thiếu cấu hình VITE_API_BASE_URL')
let accessToken: string | null = null
let refreshPromise: Promise<string> | null = null
export function setAccessToken(token: string | null) { accessToken = token }
export const http = axios.create({ baseURL, withCredentials: true, timeout: 15_000, headers: { Accept: 'application/json' } })
const refreshClient = axios.create({ baseURL, withCredentials: true, timeout: 15_000, headers: { Accept: 'application/json' } })

http.interceptors.request.use((config) => { if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`; return config })
interface RetryConfig extends InternalAxiosRequestConfig { _retried?: boolean }
http.interceptors.response.use(undefined, async (error: AxiosError<ApiFailure>) => {
  const config = error.config as RetryConfig | undefined
  const isAuthEndpoint = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/forgot-password', '/auth/reset-password', '/auth/otp/', '/auth/google/'].some(path => config?.url?.includes(path))
  if (error.response?.status !== 401 || !config || config._retried || isAuthEndpoint) return Promise.reject(error)
  config._retried = true
  try {
    refreshPromise ??= refreshClient.post<ApiSuccess<SessionData>>('/auth/refresh').then((response) => { setAccessToken(response.data.data.accessToken); return response.data.data.accessToken }).finally(() => { refreshPromise = null })
    config.headers.Authorization = `Bearer ${await refreshPromise}`
    return http(config)
  } catch (refreshError) {
    setAccessToken(null); window.dispatchEvent(new Event('auth:expired')); return Promise.reject(refreshError)
  }
})
export function apiErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiFailure>(error)) {
    const apiError = error.response?.data?.error
    if(error.response?.status===429){const seconds=Number(error.response.headers['retry-after']);if(Number.isFinite(seconds)&&seconds>0)return `Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau ${seconds>=60?`${Math.ceil(seconds/60)} phút`:`${Math.ceil(seconds)} giây`}.`}
    if (apiError?.code === 'VALIDATION_ERROR' && Array.isArray(apiError.details)) {
      const first = apiError.details[0] as { message?: unknown } | undefined
      if (typeof first?.message === 'string') return first.message
    }
    return apiError?.message ?? (error.code === 'ECONNABORTED' ? 'Máy chủ phản hồi quá chậm' : 'Không thể kết nối máy chủ')
  }
  if (error instanceof Error) return error.message
  return 'Đã xảy ra lỗi không xác định'
}
