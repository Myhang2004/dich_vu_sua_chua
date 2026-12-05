import { Navigate, Route, Routes } from 'react-router-dom'
import {PaypalReturnPage} from './components/PaypalInspectionPanel'
import {VoucherWallet} from './components/VoucherWallet'
import { useAuth } from './features/auth/useAuth'
import { ProtectedRoute, RoleRoute } from './features/auth/ProtectedRoute'
import { DashboardPage } from './pages/DashboardPage'
import { CreateServiceRequestPage } from './pages/CreateServiceRequestPage'
import { MatchingResultsPage } from './pages/MatchingResultsPage'
import { BookingStatusPage } from './pages/BookingStatusPage'
import { SubmittedRequestPage } from './pages/SubmittedRequestPage'
import { LoginPage } from './pages/LoginPage'
import { ForgotPasswordPage, ResetPasswordPage } from './pages/PasswordRecoveryPage'
import { OtpRecoveryPage } from './pages/OtpRecoveryPage'
import { RegisterPage } from './pages/RegisterPage'
import { TechnicianEntryPage } from './pages/TechnicianEntryPage'
import { AdminDashboardPage as ExistingAdminDashboardPage } from './pages/AdminDashboardPage'
import {AdminFinancePage} from './pages/AdminFinancePage'
import {AdminAiPage} from './pages/AdminAiPage'
import { ForbiddenPage } from './pages/ForbiddenPage'
import { AdminTechniciansPage } from './pages/AdminTechniciansPage'
import { AdminTechnicianDetailPage } from './pages/AdminTechnicianDetailPage'
import { AdminUsersPage } from './pages/AdminUsersPage'
import { AdminUserDetailPage } from './pages/AdminUserDetailPage'
import { AdminCatalogPage } from './pages/AdminCatalogPage'
import { AdminRequestsPage } from './pages/AdminRequestsPage'
import { AdminRequestDetailPage } from './pages/AdminRequestDetailPage'
import { TechnicianVettingTestPage } from './pages/TechnicianVettingTestPage'
import { vettingTestEnabled } from './features/technician/technician-vetting.api'

function homeForRole(role?: string) { if (role === 'ADMIN') return '/admin'; return '/app' }
function StartRoute() { const { user } = useAuth(); return <Navigate to={user ? homeForRole(user.role) : '/login'} replace /> }
function RoleDashboard() { const { user } = useAuth(); return user?.role === 'TECHNICIAN' ? (vettingTestEnabled ? <TechnicianVettingTestPage /> : <TechnicianEntryPage />) : <DashboardPage /> }
function AdminDashboardPage() { return vettingTestEnabled ? <TechnicianVettingTestPage/> : <ExistingAdminDashboardPage/> }
export default function App() {
  return <Routes>
    <Route element={<RoleRoute allowedRoles={['ADMIN']} />}><Route path="/admin/finance" element={<AdminFinancePage/>}/></Route>
    <Route path="/" element={<StartRoute />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/forgot-password" element={import.meta.env.VITE_PASSWORD_RESET_OTP_ENABLED === 'true' ? <OtpRecoveryPage /> : <ForgotPasswordPage />} />
    <Route path="/reset-password" element={<ResetPasswordPage />} />
    <Route path="/register" element={<RegisterPage />} />
    <Route element={<RoleRoute allowedRoles={['CUSTOMER']} />}><Route path="/payments/paypal/:id" element={<PaypalReturnPage/>}/></Route>
    <Route element={<RoleRoute allowedRoles={['CUSTOMER']} />}><Route path="/vouchers" element={<VoucherWallet/>}/></Route>
    <Route element={<ProtectedRoute />}><Route path="/forbidden" element={<ForbiddenPage />} /></Route>
    <Route element={<RoleRoute allowedRoles={['CUSTOMER', 'TECHNICIAN']} />}><Route path="/app" element={<RoleDashboard />} /></Route>
    <Route element={<RoleRoute allowedRoles={['CUSTOMER']} />}><Route path="/requests/new" element={<CreateServiceRequestPage />} /><Route path="/requests/:id/submitted" element={<SubmittedRequestPage />} /><Route path="/requests/:id/matches" element={<MatchingResultsPage />} /><Route path="/bookings/:id" element={<BookingStatusPage />} /></Route>
    <Route element={<RoleRoute allowedRoles={['ADMIN']} />}><Route path="/admin" element={<AdminDashboardPage />} /><Route path="/admin/ai" element={<AdminAiPage/>}/><Route path="/admin/users" element={<AdminUsersPage />} /><Route path="/admin/users/:id" element={<AdminUserDetailPage />} /><Route path="/admin/technicians" element={<AdminTechniciansPage />} /><Route path="/admin/technicians/:id" element={<AdminTechnicianDetailPage />} /><Route path="/admin/catalog" element={<AdminCatalogPage />} /><Route path="/admin/requests" element={<AdminRequestsPage />} /><Route path="/admin/requests/:id" element={<AdminRequestDetailPage />} /></Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
}
