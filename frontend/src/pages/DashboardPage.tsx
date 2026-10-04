import { CalendarOutlined, CheckCircleOutlined, ClockCircleOutlined, DownOutlined, EnvironmentOutlined, FileSearchOutlined, LogoutOutlined, PlusOutlined, SafetyCertificateOutlined, ToolOutlined, UserOutlined } from '@ant-design/icons'
import { App, Avatar, Button, Dropdown, Spin, Tag } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { listBookings, type Booking } from '../features/booking/booking.api'
import { useAuth } from '../features/auth/useAuth'
import { listServiceRequests, type ServiceRequest } from '../features/service-request/service-request.api'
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
  const { message } = App.useApp()
  const [requests,setRequests] = useState<ServiceRequest[]>([])
  const [bookings,setBookings] = useState<Booking[]>([])
  const [loading,setLoading] = useState(true)
  const displayName = user?.fullName.split(' ').at(-1) ?? 'bạn'
  const logout = async () => { await signOut(); navigate('/login', { replace: true }) }
  useEffect(() => { Promise.all([listServiceRequests(),listBookings()]).then(([requestData,bookingData]) => { setRequests(requestData.items); setBookings(bookingData.items) }).catch(error => message.error(apiErrorMessage(error))).finally(() => setLoading(false)) }, [message])
  const activeRequests = useMemo(() => requests.filter(item => !['COMPLETED','CANCELLED'].includes(item.status)),[requests])
  const acceptedBookings = useMemo(() => bookings.filter(item => item.status === 'ACCEPTED' && !['COMPLETED','CANCELLED'].includes(item.serviceRequest.status)),[bookings])
  const completedRequests = useMemo(() => requests.filter(item => item.status === 'COMPLETED'),[requests])
  const bookingByRequest = useMemo(() => new Map(bookings.map(item => [item.serviceRequest.id,item])),[bookings])
  const statusMeta: Record<string,{label:string;color:string}> = { PENDING:{label:'Chờ xử lý',color:'default'}, MATCHING:{label:'Đang tìm KTV',color:'processing'}, AWAITING_BOOKING_CONFIRMATION:{label:'Chờ KTV xác nhận',color:'gold'}, ASSIGNED:{label:'Đã phân công',color:'green'}, TRAVELING:{label:'KTV đang di chuyển',color:'cyan'}, INSPECTING:{label:'Đang kiểm tra',color:'blue'}, AWAITING_QUOTE_APPROVAL:{label:'Chờ duyệt báo giá',color:'orange'}, QUOTE_APPROVED:{label:'Đã duyệt báo giá',color:'lime'}, REPAIRING:{label:'Đang sửa chữa',color:'processing'}, AWAITING_CUSTOMER_CONFIRMATION:{label:'Chờ xác nhận hoàn thành',color:'purple'}, COMPLETED:{label:'Hoàn thành',color:'green'}, CANCELLED:{label:'Đã hủy',color:'red'}, NO_TECHNICIAN_FOUND:{label:'Chưa tìm thấy KTV',color:'volcano'} }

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
        <article><span className={styles.statIcon}><ClockCircleOutlined /></span><div><small>ĐANG XỬ LÝ</small><strong>{activeRequests.length}</strong><p>Yêu cầu sửa chữa</p></div></article>
        <article><span className={`${styles.statIcon} ${styles.gold}`}><CalendarOutlined /></span><div><small>LỊCH SẮP TỚI</small><strong>{acceptedBookings.length}</strong><p>Lịch hẹn đã xác nhận</p></div></article>
        <article><span className={`${styles.statIcon} ${styles.blue}`}><CheckCircleOutlined /></span><div><small>ĐÃ HOÀN THÀNH</small><strong>{completedRequests.length}</strong><p>Dịch vụ thành công</p></div></article>
      </section>

      <section className={styles.contentGrid}>
        <div className={styles.recentCard} id="requests">
          <div className={styles.sectionHeading}><div><h2>Yêu cầu gần đây</h2><p>Theo dõi trạng thái các dịch vụ của bạn</p></div><button type="button">Xem tất cả</button></div>
          {loading ? <div className={styles.loading}><Spin /></div> : requests.length === 0 ? <div className={styles.emptyState}><span><FileSearchOutlined /></span><h3>Bạn chưa có yêu cầu sửa chữa</h3><p>Nhấn “Tạo yêu cầu sửa chữa” phía trên, hệ thống sẽ tìm kỹ thuật viên phù hợp dựa trên kỹ năng, khoảng cách và lịch trống.</p></div> : <div className={styles.requestList}>{requests.slice(0,5).map(request => { const booking=bookingByRequest.get(request.id); const meta=statusMeta[request.status] ?? {label:request.status,color:'default'}; const start=new Date(request.preferredStartAt); return <article key={request.id} onClick={() => booking && navigate(`/bookings/${booking.id}`)} className={booking ? styles.clickable : ''}><div className={styles.requestHeader}><div><small>{request.code}</small><h3>{request.title}</h3></div><Tag color={meta.color}>{meta.label}</Tag></div><div className={styles.requestInfo}><span><CalendarOutlined /> {start.toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',year:'numeric'})}</span><span><EnvironmentOutlined /> {[request.addressLine,request.ward,request.district,request.city].filter(Boolean).join(', ')}</span>{booking?.status==='ACCEPTED'&&<span><UserOutlined /> {booking.technician.user.fullName}</span>}</div>{booking?.status==='ACCEPTED'&&<div className={styles.confirmed}><CheckCircleOutlined /> {request.status==='COMPLETED'?'Dịch vụ đã hoàn thành — Cảm ơn bạn đã sử dụng FixLink.':'Kỹ thuật viên đã xác nhận lịch'}</div>}</article>})}</div>}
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
