import { http } from '../../api/http'
import type { ApiSuccess } from '../../types/api'

export interface TechnicianMatch {
  id: string; rankPosition: number; skillScore: string; distanceScore: string; availabilityScore: string
  ratingScore: string; workloadScore: string; totalScore: string; distanceKm: string; activeJobCount: number
  earliestAvailableStart: string
  explanation: { adjustedRating?: number; requiredSkillCount?: number; matchedSkillCount?: number }
  technician: { id: string; averageRating: string; reviewCount: number; completedJobCount: number; experienceYears: number; user: { id: string; fullName: string; avatarUrl: string | null } }
}
export interface MatchingResult { id: string; status: string; candidateCount: number; matchingConfig: { version: number }; matches: TechnicianMatch[] }

export async function runMatching(serviceRequestId: string) {
  return (await http.post<ApiSuccess<MatchingResult>>(`/service-requests/${serviceRequestId}/matches`)).data.data
}
export async function getMatchingResults(serviceRequestId: string) {
  return (await http.get<ApiSuccess<MatchingResult>>(`/service-requests/${serviceRequestId}/matches`)).data.data
}
