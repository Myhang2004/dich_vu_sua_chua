import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props { children: ReactNode }
interface State { error: Error | null }

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Lỗi dựng giao diện', error, info)
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: '#f4f8f6' }}>
        <section style={{ width: 'min(560px, 100%)', padding: 28, border: '1px solid #dce7e2', borderRadius: 16, background: '#fff' }}>
          <h1 style={{ marginTop: 0, color: '#183f34' }}>Không thể hiển thị trang</h1>
          <p>Giao diện vừa gặp lỗi. Bạn hãy tải lại trang; nếu lỗi còn xuất hiện, gửi nội dung bên dưới để kiểm tra.</p>
          {import.meta.env.DEV && <pre style={{ overflow: 'auto', padding: 12, borderRadius: 8, background: '#f5f5f5', whiteSpace: 'pre-wrap' }}>{this.state.error.message}</pre>}
          <button type="button" onClick={() => window.location.reload()} style={{ padding: '10px 16px', border: 0, borderRadius: 8, color: '#fff', background: '#176b52', cursor: 'pointer' }}>Tải lại trang</button>
        </section>
      </main>
    )
  }
}
