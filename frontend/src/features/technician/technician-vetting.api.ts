import { http } from '../../api/http'
import type { ApiSuccess } from '../../types/api'

export interface VettingDocument { id: string; kind: 'CERTIFICATE'|'EXPERIENCE'|'WORK_PHOTO'; mimeType: string; sizeBytes: number; uploadedAt: string }
export interface VettingProfile {
  userId: string; fullName: string; avatarUrl: string|null; bio: string|null; experienceYears: number
  approvalStatus: 'PENDING'|'APPROVED'|'REJECTED'; version: number; submittedVersion: number|null
  submittedAt: string|null; needsAdditions: boolean; reviewNote: string|null
  skills: Array<{skillId: string; name: string; proficiencyLevel: string; experienceYears: number}>
  documents: VettingDocument[]
}
const base = '/technician-vetting'
export const vettingTestEnabled = import.meta.env.VITE_TECHNICIAN_VETTING_TEST_ENABLED === 'true'
export async function getVetting(owner?: string) { return (await http.get<ApiSuccess<VettingProfile>>(owner ? `${base}/admin/${owner}` : `${base}/me`)).data.data }
export async function saveVetting(body: {version:number;bio:string;experienceYears:number;skillIds:string[]}) { return (await http.patch<ApiSuccess<VettingProfile>>(`${base}/me`, body)).data.data }
export async function uploadVetting(file: File, kind: 'PORTRAIT'|VettingDocument['kind'], version:number) {
  const form = new FormData(); form.set('image', file); form.set('kind', kind); form.set('version', String(version))
  return (await http.post<ApiSuccess<VettingProfile>>(`${base}/me/images`, form, {timeout:30000})).data.data
}
export async function removeVetting(documentId:string, version:number) { return (await http.delete<ApiSuccess<VettingProfile>>(`${base}/me/documents/${documentId}`, {data:{version}})).data.data }
export async function uploadApprovedPortrait(owner:string, file:File, expectedAvatarUrl:string|null) {
  const form = new FormData(); form.set('image',file); form.set('expectedAvatarUrl',expectedAvatarUrl??'')
  return (await http.post<ApiSuccess<VettingProfile>>(`${base}/admin/${owner}/portrait`,form,{timeout:30000})).data.data
}
export async function submitVetting(version:number) { return (await http.post<ApiSuccess<VettingProfile>>(`${base}/me/submit`, {version})).data.data }
export async function reviewVetting(owner:string, action:'APPROVE'|'REQUEST_ADDITIONS'|'REJECT', version:number, note:string) {
  return (await http.post<ApiSuccess<VettingProfile>>(`${base}/admin/${owner}/review`, {action,version,note})).data.data
}
export async function vettingImage(owner:string, documentId:string) { return (await http.get<Blob>(`${base}/documents/${owner}/${documentId}/content`, {responseType:'blob'})).data }
export async function vettingPortrait(url:string) {
  if (!/^\/api\/v1\/technician-vetting\/portraits\/[1-9]\d*\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(url)) throw Error('Ảnh đại diện này chưa có trong bản kiểm thử')
  return (await http.get<Blob>(url.slice('/api/v1'.length), {responseType:'blob'})).data
}
