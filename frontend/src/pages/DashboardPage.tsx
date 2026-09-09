import { CalendarOutlined, CheckCircleOutlined, ClockCircleOutlined, DownOutlined, FileSearchOutlined, LogoutOutlined, PlusOutlined, SafetyCertificateOutlined, ToolOutlined } from '@ant-design/icons'
import { Avatar, Button, Dropdown } from 'antd'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../features/auth/useAuth'
import styles from './DashboardPage.module.scss'

const repairSteps = [
  { title: 'Tạo yêu cầu', description: 'Mô tả thiết bị và sự cố' },
  { title: 'Ghép kỹ thuật viên', description: 'Dựa trên kỹ năng và khoảng cách' },
  { title: 'Xác nhận lịch', description: 'Chọn thời gian phù hợp' },
  { title: 'Duyệt báo giá', description: 'Minh bạch trước khi sửa' },
  { title: 'Hoàn thành', description: 'Thanh toán và đánh giá' },
]

export function DashboardPage() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const displayName = user?.fullName.split(' ').at(-1) ?? 'bạn'
  const logout = async () => { await signOut(); navigate('/login', { replace: true }) }

  return <div className={styles.page}>
    <header className={styles.header}><div className={styles.headerInner}>
      <a className={styles.brand} href="/dashboard" aria-label="FixLink - Trang tổng quan"><span><ToolOutlined /></span><b>FixLink</b></a>
      <nav aria-label="Điều hướng chính"><a className={styles.active} href="/dashboard">Tổng quan</a><a href="#requests">Yêu cầu của tôi</a><a href="#appointments">Lịch hẹn</a></nav>
      <Dropdown trigger={['click']} menu={{ items: [{ key: 'logout', label: 'Đăng xuất', icon: <LogoutOutlined />, onClick: logout }] }}>
        <button className={styles.user} type="button"><Avatar className={styles.avatar}>{user?.fullName.charAt(0).toUpperCase()}</Avatar><span><strong>{user?.fullName}</strong><small>Khách hàng</small></span><DownOutlined className={styles.chevron} /></button>
      </Dropdown>
    </div></header>

    <main>
      <section className={styles.hero}>
        <div className={styles.heroCopy}><span className={styles.status}><i /> Hệ thống đang sẵn sàng</span><h1>Xin chào, {displayName}!</h1><p>Thiết bị gặp sự cố? Hãy để FixLink tìm đúng kỹ thuật viên cho bạn.</p></div>
        <Button className={styles.primaryAction} type="primary" size="large" icon={<PlusOutlined />} onClick={() => navigate('/requests/new')}>Tạo yêu cầu sửa chữa</Button>
      </section>

      <section className={styles.stats} aria-label="Thống kê dịch vụ">
        <article><span className={styles.statIcon}><ClockCircleOutlined /></span><div><small>ĐANG XỬ LÝ</small><strong>0</strong><p>Yêu cầu sửa chữa</p></div></article>
        <article><span className={`${styles.statIcon} ${styles.gold}`}><CalendarOutlined /></span><div><small>LỊCH SẮP TỚI</small><strong>0</strong><p>Lịch hẹn đã xác nhận</p></div></article>
        <article><span className={`${styles.statIcon} ${styles.blue}`}><CheckCircleOutlined /></span><div><small>ĐÃ HOÀN THÀNH</small><strong>0</strong><p>Dịch vụ thành công</p></div></article>
      </section>

      <section className={styles.contentGrid}>
        <div className={styles.recentCard} id="requests">
          <div className={styles.sectionHeading}><div><h2>Yêu cầu gần đây</h2><p>Theo dõi trạng thái các dịch vụ của bạn</p></div><button type="button">Xem tất cả</button></div>
          <div className={styles.emptyState}><span><FileSearchOutlined /></span><h3>Bạn chưa có yêu cầu sửa chữa</h3><p>Nhấn “Tạo yêu cầu sửa chữa” phía trên, hệ thống sẽ tìm kỹ thuật viên phù hợp dựa trên kỹ năng, khoảng cách và lịch trống.</p></div>
        </div>
        <aside>
          <section className={styles.processCard}><div className={styles.sectionHeading}><div><h2>Quy trình dịch vụ</h2><p>5 bước rõ ràng, minh bạch</p></div></div>
            <ol className={styles.processList}>{repairSteps.map((step, index) => <li key={step.title}><span>{index + 1}</span><div><strong>{step.title}</strong><small>{step.description}</small></div></li>)}</ol>
          </section>
          <section className={styles.securityCard}><span><SafetyCertificateOutlined /></span><div><strong>Tài khoản được bảo vệ</strong><p>Phiên đăng nhập của bạn đang an toàn.</p></div></section>
        </aside>
      </section>
    </main>
  </div>
}
