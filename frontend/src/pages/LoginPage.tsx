import { LockOutlined, MailOutlined } from '@ant-design/icons'
import { App, Button, Checkbox, Form, Input } from 'antd'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { AuthShell } from '../components/auth/AuthShell'
import { GoogleSignIn } from '../components/auth/GoogleSignIn'
import { useAuth } from '../features/auth/useAuth'
import type { LoginInput } from '../features/auth/auth.api'
import styles from './AuthPages.module.scss'

export function LoginPage() {
  const { user, signIn } = useAuth(); const { message } = App.useApp(); const navigate = useNavigate(); const location = useLocation(); const [submitting, setSubmitting] = useState(false)
  if (user) return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/app'} replace />
  const submit = async (values: LoginInput) => { setSubmitting(true); try { const signedInUser = await signIn(values); message.success('Đăng nhập thành công'); const from = (location.state as { from?: string } | null)?.from; navigate(from || (signedInUser.role === 'ADMIN' ? '/admin' : '/app'), { replace: true }) } catch (error) { message.error(apiErrorMessage(error)) } finally { setSubmitting(false) } }
  return <AuthShell title="Chào mừng trở lại" subtitle="Đăng nhập để tiếp tục quản lý yêu cầu sửa chữa của bạn.">
    <Form<LoginInput> layout="vertical" requiredMark={false} onFinish={submit} size="large">
      <Form.Item label="Email" name="email" rules={[{ required: true, message: 'Vui lòng nhập email' }, { type: 'email', message: 'Email không hợp lệ' }]}><Input prefix={<MailOutlined />} placeholder="ban@example.com" autoComplete="email" /></Form.Item>
      <Form.Item label="Mật khẩu" name="password" rules={[{ required: true, message: 'Vui lòng nhập mật khẩu' }]}><Input.Password prefix={<LockOutlined />} placeholder="Nhập mật khẩu" autoComplete="current-password" /></Form.Item>
    <div className={styles.formMeta}><Checkbox>Ghi nhớ thiết bị</Checkbox><Link to="/forgot-password" className={styles.mutedLink}>Quên mật khẩu?</Link></div>
      <Button type="primary" htmlType="submit" loading={submitting} block className={styles.submit}>Đăng nhập</Button>
    </Form>
    <GoogleSignIn disabled={submitting} />
    <p className={styles.switch}>Chưa có tài khoản? <Link to="/register">Đăng ký miễn phí</Link></p>
  </AuthShell>
}
