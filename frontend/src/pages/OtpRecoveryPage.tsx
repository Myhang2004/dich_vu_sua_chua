import { ArrowLeftOutlined, LockOutlined, MailOutlined, SafetyOutlined } from '@ant-design/icons'
import { Alert, Button, Form, Input, Steps } from 'antd'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiErrorMessage, http, setAccessToken } from '../api/http'
import { AuthShell } from '../components/auth/AuthShell'
import type { ApiSuccess } from '../types/api'
import styles from './AuthPages.module.scss'

export function OtpRecoveryPage() {
  const [step, setStep] = useState(0), [email, setEmail] = useState(''), [grant, setGrant] = useState('')
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [seconds, setSeconds] = useState(0)
  const [otpForm] = Form.useForm()
  useEffect(() => { if (!seconds) return; const timer = window.setTimeout(() => setSeconds(value => Math.max(0, value - 1)), 1000); return () => window.clearTimeout(timer) }, [seconds])
  const request = async (address: string) => {
    if (busy || seconds) return
    setBusy(true); setError('')
    try {
      const response = await http.post<ApiSuccess<{ message: string }>>('/auth/otp/request', { email: address })
      setEmail(address); setGrant(''); setNotice(response.data.data.message); setSeconds(60); otpForm.resetFields(); setStep(1)
    } catch (cause) { setError(apiErrorMessage(cause)) } finally { setBusy(false) }
  }
  const verify = async ({ code }: { code: string }) => {
    if (busy) return
    setBusy(true); setError('')
    try {
      const response = await http.post<ApiSuccess<{ resetToken: string }>>('/auth/otp/verify', { email, code })
      setGrant(response.data.data.resetToken); setNotice('Email đã được xác minh. Vui lòng đặt mật khẩu mới trong 5 phút.'); setStep(2)
    } catch (cause) { setError(apiErrorMessage(cause)) } finally { setBusy(false) }
  }
  const reset = async (values: { password: string; passwordConfirmation: string }) => {
    if (busy || !grant) return
    setBusy(true); setError('')
    try {
      await http.post('/auth/otp/reset', { ...values, resetToken: grant })
      setGrant(''); setAccessToken(null); window.dispatchEvent(new Event('auth:expired')); setNotice('Mật khẩu đã được thay đổi. Các phiên đăng nhập cũ đã bị vô hiệu hóa.'); setStep(3)
    } catch (cause) { setError(apiErrorMessage(cause)) } finally { setBusy(false) }
  }
  return <AuthShell title={step === 3 ? 'Đặt lại mật khẩu thành công' : 'Khôi phục mật khẩu'} subtitle="Xác minh email bằng mã OTP để bảo vệ tài khoản FixLink của bạn.">
    {step < 3 && <Steps size="small" current={step} className={styles.registrationSteps} items={[{ title: 'Email' }, { title: 'Mã OTP' }, { title: 'Mật khẩu mới' }]} />}
    {error && <Alert className={styles.recoveryNotice} type="error" showIcon title={error} />}
    {notice && <Alert className={styles.recoveryNotice} type={step === 3 ? 'success' : 'info'} showIcon title={notice} />}
    {step === 0 && <Form layout="vertical" size="large" requiredMark={false} onFinish={({ email: address }: { email: string }) => request(address.trim().toLowerCase())}>
      <Form.Item label="Email đã đăng ký" name="email" rules={[{ required: true, message: 'Vui lòng nhập email' }, { type: 'email', message: 'Email không hợp lệ' }]}><Input prefix={<MailOutlined />} autoComplete="email" maxLength={254} placeholder="Email tài khoản FixLink" /></Form.Item>
      <Button type="primary" htmlType="submit" block loading={busy} className={styles.submit}>Gửi mã OTP</Button>
    </Form>}
    {step === 1 && <>
      <p>Mã có hiệu lực 5 phút. Không chia sẻ OTP với bất kỳ ai.</p>
      <Form form={otpForm} layout="vertical" size="large" requiredMark={false} onFinish={verify}>
        <Form.Item label="Mã xác minh 6 chữ số" name="code" rules={[{ required: true, message: 'Vui lòng nhập mã OTP' }, { pattern: /^\d{6}$/, message: 'Mã OTP phải gồm 6 chữ số' }]}><Input prefix={<SafetyOutlined />} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" style={{ letterSpacing: 6, fontSize: 22 }} /></Form.Item>
        <Button type="primary" htmlType="submit" block loading={busy} className={styles.submit}>Xác minh mã OTP</Button>
      </Form>
      <div className={styles.formActions}><Button disabled={busy || seconds > 0} onClick={() => request(email)}>{seconds ? `Gửi lại sau ${seconds}s` : 'Gửi lại mã'}</Button><Button disabled={busy} onClick={() => { setStep(0); setNotice(''); setError(''); setSeconds(0) }}>Đổi email</Button></div>
    </>}
    {step === 2 && <Form layout="vertical" size="large" requiredMark={false} onFinish={reset}>
      <Form.Item label="Mật khẩu mới" name="password" rules={[{ required: true, message: 'Vui lòng nhập mật khẩu mới' }, { min: 12, message: 'Mật khẩu phải có ít nhất 12 ký tự' }, { max: 128, message: 'Mật khẩu quá dài' }, { validator: (_, value: string | undefined) => !value || new TextEncoder().encode(value).length <= 72 ? Promise.resolve() : Promise.reject(new Error('Mật khẩu không được vượt quá 72 byte')) }]}><Input.Password prefix={<LockOutlined />} autoComplete="new-password" maxLength={128} placeholder="Ít nhất 12 ký tự" /></Form.Item>
      <Form.Item label="Xác nhận mật khẩu mới" name="passwordConfirmation" dependencies={['password']} rules={[{ required: true, message: 'Vui lòng nhập lại mật khẩu' }, ({ getFieldValue }) => ({ validator: (_, value: string) => !value || value === getFieldValue('password') ? Promise.resolve() : Promise.reject(new Error('Xác nhận mật khẩu không khớp')) })]}><Input.Password prefix={<LockOutlined />} autoComplete="new-password" maxLength={128} /></Form.Item>
      <Button type="primary" htmlType="submit" block loading={busy} className={styles.submit}>Đặt lại mật khẩu</Button>
      <p className={styles.switch}><Button type="link" disabled={busy} onClick={() => { setStep(1); setGrant(''); setNotice('Yêu cầu mã OTP mới để xác minh lại.'); setError('') }}>Xác minh lại bằng OTP</Button></p>
    </Form>}
    {step === 3 ? <Button href="/login" type="primary" block size="large">Quay lại đăng nhập</Button> : <p className={styles.switch}><Link to="/login"><ArrowLeftOutlined /> Quay lại đăng nhập</Link></p>}
  </AuthShell>
}
