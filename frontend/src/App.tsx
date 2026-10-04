import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './features/auth/useAuth'
import { ProtectedRoute } from './features/auth/ProtectedRoute'
import { DashboardPage } from './pages/DashboardPage'
import { CreateServiceRequestPage } from './pages/CreateServiceRequestPage'
import { MatchingResultsPage } from './pages/MatchingResultsPage'
import { BookingStatusPage } from './pages/BookingStatusPage'
import { SubmittedRequestPage } from './pages/SubmittedRequestPage'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'
import { TechnicianDashboardPage } from './pages/TechnicianDashboardPage'

function StartRoute() { const { user } = useAuth(); return <Navigate to={user ? '/app' : '/login'} replace /> }
function RoleDashboard() { const { user } = useAuth(); return user?.role === 'TECHNICIAN' ? <TechnicianDashboardPage /> : <DashboardPage /> }
export default function App() {
  return <Routes>
    <Route path="/" element={<StartRoute />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/register" element={<RegisterPage />} />
    <Route element={<ProtectedRoute />}><Route path="/app" element={<RoleDashboard />} /><Route path="/requests/new" element={<CreateServiceRequestPage />} /><Route path="/requests/:id/submitted" element={<SubmittedRequestPage />} /><Route path="/requests/:id/matches" element={<MatchingResultsPage />} /><Route path="/bookings/:id" element={<BookingStatusPage />} /></Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
}
