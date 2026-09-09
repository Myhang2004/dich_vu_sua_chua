import { LockOutlined, MailOutlined, PhoneOutlined, UserOutlined } from '@ant-design/icons'
import { App, Button, Form, Input } from 'antd'
import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { AuthShell } from '../components/auth/AuthShell'
import { useAuth } from '../features/auth/useAuth'
import type { RegisterInput } from '../features/auth/auth.api'
import styles from './AuthPages.module.scss'

export function RegisterPage() {
  const { user, signUp } = useAuth(); const { message } = App.useApp(); const navigate = useNavigate(); const [submitting, setSubmitting] = useState(false)
  if (user) return <Navigate to="/app" replace />
  const submit = async (values: RegisterInput) => { setSubmitting(true); try { await signUp(values); message.success('Tạo tài khoản thành công'); navigate('/app', { replace: true }) } catch (error) { message.error(apiErrorMessage(error)) } finally { setSubmitting(false) } }
  return <AuthShell title="Tạo tài khoản" subtitle="Bắt đầu đặt dịch vụ sửa chữa tại nhà chỉ trong vài phút.">
    <Form<RegisterInput> layout="vertical" requiredMark={false} onFinish={submit} size="large">
      <Form.Item label="Họ và tên" name="fullName" rules={[{ required: true, min: 2, message: 'Họ tên cần ít nhất 2 ký tự' }]}><Input prefix={<UserOutlined />} placeholder="Nguyễn Văn An" autoComplete="name" /></Form.Item>
      <div className={styles.twoColumns}><Form.Item label="Email" name="email" rules={[{ required: true, type: 'email', message: 'Email không hợp lệ' }]}><Input prefix={<MailOutlined />} placeholder="ban@example.com" autoComplete="email" /></Form.Item><Form.Item label="Số điện thoại" name="phone" rules={[{ pattern: /^(?:\+84|0)(?:3|5|7|8|9)\d{8}$/, message: 'Số điện thoại không hợp lệ' }]}><Input prefix={<PhoneOutlined />} placeholder="0912345678" autoComplete="tel" /></Form.Item></div>
      <Form.Item label="Mật khẩu" name="password" extra="Ít nhất 12 ký tự" rules={[{ required: true, min: 12, message: 'Mật khẩu cần ít nhất 12 ký tự' }]}><Input.Password prefix={<LockOutlined />} placeholder="Tạo mật khẩu an toàn" autoComplete="new-password" /></Form.Item>
      <Form.Item label="Xác nhận mật khẩu" name="passwordConfirmation" dependencies={['password']} rules={[{ required: true, message: 'Vui lòng xác nhận mật khẩu' }, ({ getFieldValue }) => ({ validator(_, value) { return !value || getFieldValue('password') === value ? Promise.resolve() : Promise.reject(new Error('Mật khẩu xác nhận không khớp')) } })]}><Input.Password prefix={<LockOutlined />} placeholder="Nhập lại mật khẩu" autoComplete="new-password" /></Form.Item>
      <Button type="primary" htmlType="submit" loading={submitting} block className={styles.submit}>Tạo tài khoản</Button>
    </Form>
    <p className={styles.switch}>Đã có tài khoản? <Link to="/login">Đăng nhập</Link></p>
  </AuthShell>
}
