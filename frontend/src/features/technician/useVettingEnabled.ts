import { useEffect, useState } from 'react'
import { http } from '../../api/http'
import type { ApiSuccess } from '../../types/api'

export function useVettingEnabled() {
  const [enabled, setEnabled] = useState<boolean>()
  useEffect(() => {
    let active = true
    void http.get<ApiSuccess<{enabled:boolean}>>('/technician-vetting/capabilities')
      .then(response => { if (active) setEnabled(response.data.data.enabled) })
      .catch(() => { if (active) setEnabled(false) })
    return () => { active = false }
  }, [])
  return enabled
}
