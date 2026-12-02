import { ArrowLeftOutlined, LockOutlined, MailOutlined } from '@ant-design/icons'
import { Alert, Button, Form, Input } from 'antd'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiErrorMessage, setAccessToken } from '../api/http'
import { AuthShell } from '../components/auth/AuthShell'
import { forgotPassword, resetPassword } from '../features/auth/auth.api'
import styles from './AuthPages.module.scss'

export function ForgotPasswordPage() {
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [cooldown, setCooldown] = useState(0)
  useEffect(() => {
    if (!cooldown) return
    const timer = window.setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])
  const submit = async ({ email }: { email: string }) => {
    if (submitting || cooldown) return
    setSubmitting(true); setError(''); setNotice('')
    try { setNotice((await forgotPassword(email.trim().toLowerCase())).message); setCooldown(60) }
    catch (cause) { setError(apiErrorMessage(cause)) }
    finally { setSubmitting(false) }
  }
  return <AuthShell title="Quên mật khẩu?" subtitle="Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu.">
    {notice && <Alert className={styles.recoveryNotice} type="success" showIcon title="Kiểm tra hộp thư của bạn" description={notice} />}
    {error && <Alert className={styles.recoveryNotice} type="error" showIcon title={error} />}
    <Form layout="vertical" requiredMark={false} size="large" onFinish={submit}>
      <Form.Item name="email" label="Email đăng ký" rules={[{ required: true, message: 'Vui lòng nhập email' }, { type: 'email', message: 'Email không hợp lệ' }]}>
        <Input prefix={<MailOutlined />} autoComplete="email" placeholder="ban@example.com" maxLength={254} />
      </Form.Item>
      <Button block type="primary" htmlType="submit" className={styles.submit} loading={submitting} disabled={cooldown > 0}>
        {cooldown ? `Gửi lại sau ${cooldown} giây` : 'Gửi liên kết đặt lại mật khẩu'}
      </Button>
    </Form>
    <p className={styles.switch}><Link to="/login"><ArrowLeftOutlined /> Quay lại đăng nhập</Link></p>
  </AuthShell>
}

export function ResetPasswordPage() {
  // A fragment is not sent to the web server or Referer. Remove it from the
  // address bar/history once read; never persist recovery tokens in storage.
  const [token, setToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  }, [])
  const submit = async (values: { password: string; passwordConfirmation: string }) => {
    if (!token || submitting) return
    setSubmitting(true); setError('')
    try {
      await resetPassword({ ...values, token })
      setToken(''); setAccessToken(null); window.dispatchEvent(new Event('auth:expired')); setSuccess(true)
    } catch (cause) { setError(apiErrorMessage(cause)) }
    finally { setSubmitting(false) }
  }
  return <AuthShell title={success ? 'Đã đặt lại mật khẩu' : 'Đặt mật khẩu mới'} subtitle={success ? 'Các phiên đăng nhập cũ đã được vô hiệu hóa. Hãy đăng nhập lại bằng mật khẩu mới.' : 'Liên kết có hiệu lực 15 phút và chỉ sử dụng một lần.'}>
    {success ? <Button block type="primary" size="large" href="/login">Đăng nhập bằng mật khẩu mới</Button>
      : !token ? <Alert type="warning" showIcon title="Thiếu liên kết đặt lại mật khẩu" description={<>Vui lòng mở liên kết trong email hoặc <Link to="/forgot-password">yêu cầu liên kết mới</Link>.</>} />
      : <>
        {error && <Alert className={styles.recoveryNotice} type="error" showIcon title={error} description={<Link to="/forgot-password">Yêu cầu liên kết mới</Link>} />}
        <Form layout="vertical" requiredMark={false} size="large" onFinish={submit}>
          <Form.Item label="Mật khẩu mới" name="password" rules={[
            { required: true, message: 'Vui lòng nhập mật khẩu mới' },
            { min: 12, message: 'Mật khẩu phải có ít nhất 12 ký tự' },
            { max: 128, message: 'Mật khẩu quá dài' },
            { validator: (_, value: string | undefined) => !value || new TextEncoder().encode(value).length <= 72 ? Promise.resolve() : Promise.reject(new Error('Mật khẩu không được vượt quá 72 byte')) },
          ]}>
            <Input.Password prefix={<LockOutlined />} autoComplete="new-password" placeholder="Ít nhất 12 ký tự" maxLength={128} />
          </Form.Item>
          <Form.Item label="Nhập lại mật khẩu mới" name="passwordConfirmation" dependencies={['password']} rules={[
            { required: true, message: 'Vui lòng xác nhận mật khẩu' },
            ({ getFieldValue }) => ({ validator: (_, value: string) => !value || getFieldValue('password') === value ? Promise.resolve() : Promise.reject(new Error('Xác nhận mật khẩu không khớp')) }),
          ]}>
            <Input.Password prefix={<LockOutlined />} autoComplete="new-password" placeholder="Nhập lại mật khẩu" maxLength={128} />
          </Form.Item>
          <Button block type="primary" htmlType="submit" loading={submitting} className={styles.submit}>Lưu mật khẩu mới</Button>
        </Form>
      </>}
    {!success && <p className={styles.switch}><Link to="/login"><ArrowLeftOutlined /> Quay lại đăng nhập</Link></p>}
  </AuthShell>
}
