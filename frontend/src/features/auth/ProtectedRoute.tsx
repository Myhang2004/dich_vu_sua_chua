import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Spin } from 'antd'
import { useAuth } from './useAuth'
import type { UserRole } from '../../types/api'
import styles from './ProtectedRoute.module.scss'
export function ProtectedRoute() { const { user, initializing } = useAuth(); const location = useLocation(); if (initializing) return <div className={styles.loading}><Spin size="large" tip="Đang kiểm tra phiên đăng nhập"><div className={styles.tipSpace} /></Spin></div>; return user ? <Outlet /> : <Navigate to="/login" state={{ from: location.pathname }} replace /> }

export function RoleRoute({ allowedRoles }: { allowedRoles: UserRole[] }) {
  const { user, initializing } = useAuth()
  const location = useLocation()

  if (initializing) return <div className={styles.loading}><Spin size="large" tip="Đang kiểm tra quyền truy cập"><div className={styles.tipSpace} /></Spin></div>
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />
  if (!allowedRoles.includes(user.role)) return <Navigate to="/forbidden" replace />

  return <Outlet />
}
