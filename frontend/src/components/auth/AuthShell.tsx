import { CheckCircleFilled, CustomerServiceOutlined, EnvironmentOutlined, SafetyCertificateOutlined, StarFilled, ToolOutlined } from '@ant-design/icons'
import type { ReactNode } from 'react'
import styles from './AuthShell.module.scss'

export function AuthShell({ children, title, subtitle }: { children: ReactNode; title: string; subtitle: string }) {
  return <main className={styles.page}>
    <section className={styles.story}>
      <div className={styles.topBar}><div className={styles.brand}><span className={styles.logo}><ToolOutlined /></span><span>FixLink</span></div><span className={styles.serviceBadge}><span /> Dịch vụ đang hoạt động</span></div>
      <div className={styles.storyContent}>
        <span className={styles.eyebrow}>NỀN TẢNG ĐIỀU PHỐI SỬA CHỮA TẠI NHÀ</span>
        <h1>Khách không cần<br />biết phải gọi ai.</h1>
        <p>Mô tả sự cố, chọn thời gian. Hệ thống sẽ tìm kỹ thuật viên phù hợp dựa trên kỹ năng, khoảng cách và lịch trống.</p>
        <div className={styles.features}>
          <div><CustomerServiceOutlined /><span><strong>Điều phối thông minh</strong><small>Đề xuất có giải thích điểm số</small></span></div>
          <div><EnvironmentOutlined /><span><strong>Kỹ thuật viên gần bạn</strong><small>Tối ưu khoảng cách di chuyển</small></span></div>
          <div><SafetyCertificateOutlined /><span><strong>Minh bạch và an toàn</strong><small>Xác nhận báo giá trước khi sửa</small></span></div>
        </div>
        <div className={styles.proof}>
          <div><strong>4.8 <StarFilled /></strong><span>Đánh giá trung bình</span></div>
          <i />
          <div><strong>300+</strong><span>Lượt sửa thành công</span></div>
          <i />
          <div><strong>24/7</strong><span>Tiếp nhận yêu cầu</span></div>
        </div>
      </div>
      <span className={styles.decorOne} /><span className={styles.decorTwo} />
    </section>
    <section className={styles.formSide}>
      <span className={styles.formGlowOne} /><span className={styles.formGlowTwo} />
      <div className={styles.formWrap}><div className={styles.mobileBrand}><span><ToolOutlined /></span> FixLink</div><div className={styles.secure}><CheckCircleFilled /> Kết nối được bảo vệ an toàn</div><h2>{title}</h2><p className={styles.subtitle}>{subtitle}</p>{children}<div className={styles.support}><CustomerServiceOutlined /><span>Cần hỗ trợ? <strong>Liên hệ bộ phận chăm sóc khách hàng</strong></span></div></div>
      <p className={styles.footer}>© 2026 FixLink · Điều phối sửa chữa thông minh</p>
    </section>
  </main>
}
