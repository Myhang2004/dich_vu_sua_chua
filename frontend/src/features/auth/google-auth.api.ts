import { http } from '../../api/http'
import type { ApiSuccess, SessionData } from '../../types/api'

export interface GoogleChallenge { challengeId: string; nonce: string; clientId: string; expiresInSeconds: number }
export type GoogleSession = SessionData & { kind: 'SESSION' }
export type GoogleLoginResult = GoogleSession | { kind: 'LINK_REQUIRED'; challengeId: string; message: string }
export async function beginGoogleSignIn() {
  return (await http.post<ApiSuccess<GoogleChallenge>>('/auth/google/challenge', {})).data.data
}
export async function verifyGoogleSignIn(challengeId: string, credential: string) {
  return (await http.post<ApiSuccess<GoogleLoginResult>>('/auth/google/login', { challengeId, credential })).data.data
}
export async function linkGoogleSignIn(challengeId: string, password: string) {
  return (await http.post<ApiSuccess<GoogleSession>>('/auth/google/link', { challengeId, password, consent: true })).data.data
}
