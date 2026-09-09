import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './features/auth/useAuth'
import { ProtectedRoute } from './features/auth/ProtectedRoute'
import { DashboardPage } from './pages/DashboardPage'
import { CreateServiceRequestPage } from './pages/CreateServiceRequestPage'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'

function StartRoute() { const { user } = useAuth(); return <Navigate to={user ? '/app' : '/login'} replace /> }
export default function App() {
  return <Routes>
    <Route path="/" element={<StartRoute />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/register" element={<RegisterPage />} />
    <Route element={<ProtectedRoute />}><Route path="/app" element={<DashboardPage />} /><Route path="/requests/new" element={<CreateServiceRequestPage />} /></Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
}
