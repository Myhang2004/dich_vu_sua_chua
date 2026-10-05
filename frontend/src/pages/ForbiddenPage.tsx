import { Button, Result } from 'antd'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../features/auth/useAuth'

export function ForbiddenPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const home = user?.role === 'ADMIN' ? '/admin' : '/app'

  return <Result status="403" title="Bạn không có quyền truy cập" subTitle="Tài khoản hiện tại không được phép mở khu vực này." extra={<Button type="primary" onClick={() => navigate(home, { replace: true })}>Về trang của tôi</Button>} />
}
