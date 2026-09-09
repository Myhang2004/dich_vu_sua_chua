import { CalendarOutlined, LogoutOutlined, PlusOutlined, SafetyCertificateOutlined, SearchOutlined, ToolOutlined } from '@ant-design/icons'
import { Avatar, Button, Card, Dropdown, Steps, Tag } from 'antd'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../features/auth/useAuth'
import styles from './DashboardPage.module.scss'

export function DashboardPage() {
  const { user, signOut } = useAuth(); const navigate = useNavigate()
  const logout = async () => { await signOut(); navigate('/login', { replace: true }) }
  return <div className={styles.page}>
    <header><div className={styles.brand}><span><ToolOutlined /></span>FixLink</div><nav><a className={styles.active}>Tổng quan</a><a>Yêu cầu của tôi</a><a>Đặt lịch</a></nav><Dropdown menu={{ items: [{ key: 'logout', label: 'Đăng xuất', icon: <LogoutOutlined />, onClick: logout }] }}><button className={styles.user}><Avatar>{user?.fullName.charAt(0).toUpperCase()}</Avatar><span><strong>{user?.fullName}</strong><small>Khách hàng</small></span></button></Dropdown></header>
    <main><section className={styles.welcome}><div><Tag color="green">HỆ THỐNG ĐÃ SẴN SÀNG</Tag><h1>Xin chào, {user?.fullName.split(' ').at(-1)}!</h1><p>Bạn đang cần hỗ trợ thiết bị nào hôm nay?</p></div><Button type="primary" size="large" icon={<PlusOutlined />}>Tạo yêu cầu sửa chữa</Button></section>
      <section className={styles.grid}>
        <Card className={styles.mainCard}><div className={styles.cardTitle}><span><SearchOutlined /></span><div><h2>Quy trình sửa chữa minh bạch</h2><p>Theo dõi từng bước từ yêu cầu đến hoàn thành</p></div></div><Steps direction="vertical" current={1} items={[{ title: 'Tạo yêu cầu', description: 'Chọn thiết bị, sự cố và thời gian' }, { title: 'Matching kỹ thuật viên', description: 'Chấm điểm kỹ năng, khoảng cách và lịch trống' }, { title: 'Đặt lịch', description: 'Kỹ thuật viên xác nhận thời gian' }, { title: 'Báo giá và sửa chữa', description: 'Bạn duyệt báo giá trước khi sửa' }, { title: 'Hoàn thành và đánh giá', description: 'Xác nhận kết quả dịch vụ' }]} /></Card>
        <div className={styles.side}><Card><div className={styles.stat}><span className={styles.gold}><CalendarOutlined /></span><div><small>LỊCH ĐANG HOẠT ĐỘNG</small><strong>0</strong><p>Bạn chưa có lịch sửa chữa</p></div></div></Card><Card><div className={styles.stat}><span><SafetyCertificateOutlined /></span><div><small>BẢO MẬT TÀI KHOẢN</small><strong className={styles.safe}>An toàn</strong><p>Phiên đăng nhập được bảo vệ</p></div></div></Card></div>
      </section>
    </main>
  </div>
}
