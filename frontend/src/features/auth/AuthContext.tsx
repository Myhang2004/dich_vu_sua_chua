import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { setAccessToken } from '../../api/http'
import type { AuthUser } from '../../types/api'
import * as authApi from './auth.api'
import { AuthContext, type AuthContextValue } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null); const [initializing, setInitializing] = useState(true)
  const applySession = useCallback((session: { accessToken: string; user: AuthUser }) => { setAccessToken(session.accessToken); setUser(session.user) }, [])
  useEffect(() => {
    let active = true
    authApi.restoreSession().then((session) => { if (active) applySession(session) }).catch(() => { if (active) { setAccessToken(null); setUser(null) } }).finally(() => { if (active) setInitializing(false) })
    const expired = () => setUser(null); window.addEventListener('auth:expired', expired)
    return () => { active = false; window.removeEventListener('auth:expired', expired) }
  }, [applySession])
  const value = useMemo<AuthContextValue>(() => ({ user, initializing, signIn: async (input) => { const session = await authApi.login(input); applySession(session); return session.user }, signUp: async (input) => applySession(await authApi.register(input)), completeExternalSignIn: applySession, signOut: async () => { try { await authApi.logout() } finally { setAccessToken(null); setUser(null) } } }), [user, initializing, applySession])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
