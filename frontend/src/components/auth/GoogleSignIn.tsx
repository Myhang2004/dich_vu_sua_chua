import { GoogleOutlined, LockOutlined } from '@ant-design/icons'
import { Alert, App, Button, Checkbox, Divider, Form, Input, Modal, Spin } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiErrorMessage } from '../../api/http'
import { beginGoogleSignIn, linkGoogleSignIn, verifyGoogleSignIn, type GoogleChallenge } from '../../features/auth/google-auth.api'
import { loadGoogleIdentity } from '../../features/auth/google-identity'
import { useAuth } from '../../features/auth/useAuth'
import type { SessionData } from '../../types/api'
import styles from './GoogleSignIn.module.scss'

// Separate compile-time opt-ins; existing/default launch profiles remain OFF.
export function GoogleSignIn({ disabled = false }: { disabled?: boolean }) {
  const testEnabled = import.meta.env.VITE_GOOGLE_AUTH_TEST_ENABLED === 'true'
  const mainEnabled = import.meta.env.VITE_GOOGLE_AUTH_MAIN_ENABLED === 'true'
  const origins = mainEnabled ? ['http://127.0.0.1:5173', 'http://localhost:5173']
    : ['http://127.0.0.1:5174', 'http://localhost:5174']
  if (testEnabled === mainEnabled || !origins.includes(window.location.origin) ||
      import.meta.env.VITE_API_BASE_URL !== '/api/v1') return null
  return <GoogleSignInFlow disabled={disabled} />
}
function GoogleSignInFlow({ disabled }: { disabled: boolean }) {
  const { completeExternalSignIn } = useAuth(); const { message } = App.useApp(); const navigate = useNavigate()
  const [open, setOpen] = useState(false), [stage, setStage] = useState<'preparing' | 'ready' | 'verifying' | 'link' | 'error'>('preparing')
  const [error, setError] = useState(''), [linking, setLinking] = useState(false)
  const [form] = Form.useForm<{ password: string; consent: boolean }>()
  const slot = useRef<HTMLDivElement>(null), attempt = useRef(0), inFlight = useRef(false)
  const challenge = useRef<GoogleChallenge | null>(null), expiresAt = useRef(0)
  useEffect(() => () => { attempt.current++; challenge.current = null }, [])
  useEffect(() => {
    if (!open || stage === 'preparing' || stage === 'error') return
    const timer = setTimeout(() => {
      // An already-submitted request is verified by the backend, not cancelled here.
      if (!inFlight.current) { attempt.current++; challenge.current = null; setError('Phiên Google đã hết hạn. Vui lòng bắt đầu lại.'); setStage('error'); form.resetFields() }
    }, Math.max(0, expiresAt.current - Date.now()))
    return () => clearTimeout(timer)
  }, [open, stage, form])
  const finish = (session: SessionData) => {
    if (session.user.role !== 'CUSTOMER') throw new Error('Google chỉ dành cho tài khoản khách hàng.')
    completeExternalSignIn(session); form.resetFields(); challenge.current = null; setOpen(false)
    message.success('Đăng nhập Google thành công'); navigate('/app', { replace: true })
  }
  const start = async () => {
    if (inFlight.current) return
    const version = ++attempt.current; inFlight.current = true; challenge.current = null
    setOpen(true); setStage('preparing'); setError(''); form.resetFields()
    try {
      const client = await loadGoogleIdentity()
      if (attempt.current !== version) return
      const draft = await beginGoogleSignIn()
      if (attempt.current !== version) return
      challenge.current = draft; expiresAt.current = Date.now() + draft.expiresInSeconds * 1000
      client.initialize({ client_id: draft.clientId, nonce: draft.nonce, ux_mode: 'popup', auto_select: false,
        callback: response => {
          if (attempt.current !== version || inFlight.current || !response.credential || !challenge.current) return
          inFlight.current = true; setStage('verifying'); setError('')
          void verifyGoogleSignIn(draft.challengeId, response.credential).then(result => {
            if (attempt.current !== version) return
            if (result.kind === 'LINK_REQUIRED') { challenge.current = { ...draft, challengeId: result.challengeId }; setStage('link') }
            else finish(result)
          }).catch(reason => { if (attempt.current === version) { setError(apiErrorMessage(reason)); setStage('error') } })
            .finally(() => { if (attempt.current === version) inFlight.current = false })
        } })
      // Modal stays mounted during preparation, so GIS renders into a real node.
      if (!slot.current) throw new Error('Không thể hiển thị nút Google. Vui lòng mở lại.')
      slot.current.replaceChildren()
      client.renderButton(slot.current, { theme: 'outline', size: 'large', text: 'continue_with', width: Math.min(360, slot.current.clientWidth || 280), locale: 'vi' })
      setStage('ready')
    } catch (reason) { if (attempt.current === version) { setError(apiErrorMessage(reason)); setStage('error') } }
    finally { if (attempt.current === version) inFlight.current = false }
  }
  const close = () => {
    if (inFlight.current) return
    attempt.current++; challenge.current = null; form.resetFields(); setError(''); setOpen(false)
  }
  const link = async ({ password }: { password: string }) => {
    const draft = challenge.current
    if (!draft || inFlight.current) return
    if (Date.now() >= expiresAt.current) { setError('Phiên liên kết đã hết hạn. Vui lòng bắt đầu lại.'); setStage('error'); return }
    inFlight.current = true; setLinking(true); setError(''); const version = attempt.current
    try { const session = await linkGoogleSignIn(draft.challengeId, password); if (attempt.current === version) finish(session) }
    catch (reason) { if (attempt.current === version) setError(apiErrorMessage(reason)) }
    finally { form.resetFields(['password']); if (attempt.current === version) { inFlight.current = false; setLinking(false) } }
  }
  return <>
    <Divider plain>hoặc</Divider>
    <Button block size="large" icon={<GoogleOutlined />} disabled={disabled || open} onClick={() => void start()}>Tiếp tục với Google</Button>
    <p className={styles.hint}>Dành cho khách hàng · Đăng nhập hoặc tạo tài khoản bằng Google.</p>
    <Modal open={open} forceRender centered width={460} title={stage === 'link' ? 'Liên kết tài khoản FixLink' : 'Tiếp tục với Google'} footer={null}
      closable={stage !== 'preparing' && stage !== 'verifying' && !linking} maskClosable={false} keyboard={false} onCancel={close}>
      <div className={styles.content}>
        {(stage === 'preparing' || stage === 'verifying') && <div className={styles.progress}><Spin /><p>{stage === 'preparing' ? 'Đang chuẩn bị đăng nhập Google…' : 'Đang xác minh với FixLink…'}</p></div>}
        <div ref={slot} className={styles.googleButton} style={{ display: stage === 'ready' ? 'flex' : 'none' }} />
        {stage === 'ready' && <p className={styles.hint}>Chọn tài khoản trong cửa sổ Google. Bạn không cần nhập mật khẩu Google vào FixLink.</p>}
        {error && <Alert type="warning" showIcon title={error} />}
        {stage === 'error' && <Button block onClick={() => void start()}>Bắt đầu lại</Button>}
        {stage === 'link' && <>
          <p>Email này đã có tài khoản FixLink. Nhập <strong>mật khẩu FixLink hiện tại</strong> để xác nhận quyền liên kết.</p>
          <Form form={form} layout="vertical" onFinish={link} disabled={linking}>
            <Form.Item name="password" label="Mật khẩu FixLink" rules={[{ required: true, message: 'Vui lòng nhập mật khẩu FixLink' }]}><Input.Password prefix={<LockOutlined />} autoComplete="current-password" maxLength={128} /></Form.Item>
            <Form.Item name="consent" valuePropName="checked" rules={[{ validator: (_, value) => value === true ? Promise.resolve() : Promise.reject(new Error('Bạn cần đồng ý liên kết để tiếp tục.')) }]}><Checkbox>Tôi đồng ý liên kết tài khoản Google này với tài khoản FixLink của tôi.</Checkbox></Form.Item>
            <Button block type="primary" htmlType="submit" loading={linking}>Xác nhận liên kết và đăng nhập</Button>
          </Form>
        </>}
        <Button block type="text" onClick={close} disabled={stage === 'preparing' || stage === 'verifying' || linking}>Quay lại đăng nhập bằng mật khẩu</Button>
      </div>
    </Modal>
  </>
}
