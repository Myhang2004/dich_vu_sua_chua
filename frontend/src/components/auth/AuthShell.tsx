import { CustomerServiceOutlined, EnvironmentOutlined, SafetyCertificateOutlined, ToolOutlined } from '@ant-design/icons'
import type { ReactNode } from 'react'
import styles from './AuthShell.module.scss'

export function AuthShell({ children, title, subtitle }: { children: ReactNode; title: string; subtitle: string }) {
  return <main className={styles.page}>
    <section className={styles.story}>
      <div className={styles.brand}><span className={styles.logo}><ToolOutlined /></span><span>FixLink</span></div>
      <div className={styles.storyContent}>
        <span className={styles.eyebrow}>SỬA CHỮA TẠI NHÀ, ĐÚNG NGƯỜI ĐÚNG VIỆC</span>
        <h1>Khách không cần<br />biết phải gọi ai.</h1>
        <p>Mô tả sự cố, chọn thời gian. Hệ thống sẽ tìm kỹ thuật viên phù hợp dựa trên kỹ năng, khoảng cách và lịch trống.</p>
        <div className={styles.features}>
          <div><CustomerServiceOutlined /><span><strong>Điều phối thông minh</strong><small>Đề xuất có giải thích điểm số</small></span></div>
          <div><EnvironmentOutlined /><span><strong>Kỹ thuật viên gần bạn</strong><small>Tối ưu khoảng cách di chuyển</small></span></div>
          <div><SafetyCertificateOutlined /><span><strong>Minh bạch và an toàn</strong><small>Xác nhận báo giá trước khi sửa</small></span></div>
        </div>
      </div>
      <span className={styles.decorOne} /><span className={styles.decorTwo} />
    </section>
    <section className={styles.formSide}><div className={styles.formWrap}><div className={styles.mobileBrand}><ToolOutlined /> FixLink</div><h2>{title}</h2><p className={styles.subtitle}>{subtitle}</p>{children}<p className={styles.footer}>© 2026 FixLink · Dịch vụ sửa chữa tại nhà</p></div></section>
  </main>
}
