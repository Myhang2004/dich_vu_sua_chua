import { createContext } from 'react'
import type { AuthUser, SessionData } from '../../types/api'
import type { LoginInput, RegistrationInput } from './auth.api'

export interface AuthContextValue { user: AuthUser | null; initializing: boolean; signIn(input: LoginInput): Promise<AuthUser>; signUp(input: RegistrationInput): Promise<void>; completeExternalSignIn(session: SessionData): void; signOut(): Promise<void> }
export const AuthContext = createContext<AuthContextValue | null>(null)
