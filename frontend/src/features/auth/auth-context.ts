import { createContext } from 'react'
import type { AuthUser } from '../../types/api'
import type { LoginInput, RegisterInput } from './auth.api'

export interface AuthContextValue { user: AuthUser | null; initializing: boolean; signIn(input: LoginInput): Promise<AuthUser>; signUp(input: RegisterInput): Promise<void>; signOut(): Promise<void> }
export const AuthContext = createContext<AuthContextValue | null>(null)
