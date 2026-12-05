import { TechnicianAvatar } from './TechnicianAvatar'
import {CalendarOutlined, ClockCircleOutlined, EnvironmentOutlined, InfoCircleOutlined, ReloadOutlined} from '@ant-design/icons'
import {Button} from 'antd'
import type {Booking} from '../features/booking/booking.api'
import styles from './OpenAssignmentSummary.module.scss'

export function OpenAssignmentSummary({booking, onRefresh, onReschedule, onOverview, onCancel}: {
  booking: Booking
  onRefresh(): void
  onReschedule(): void
  onOverview(): void
  onCancel?: () => void
}) {
  const request = booking.serviceRequest
  const assigning = request.assignmentStatus === 'AUTO_ASSIGNING'
  const needsHelp = request.assignmentStatus === 'NEEDS_ADMIN'
  const start = new Date(request.preferredStartAt ?? booking.scheduledStartAt)
  const end = new Date(request.preferredEndAt ?? booking.scheduledEndAt)
  const auto = request.autoAssignAt ? new Date(request.autoAssignAt) : undefined
  const validDate = (date: Date) => Number.isFinite(date.getTime())
  const time = (date: Date) => date.toLocaleTimeString('vi-VN', {hour: '2-digit', minute: '2-digit'})
  const fullDate = (date: Date) => date.toLocaleDateString('vi-VN', {day: '2-digit', month: '2-digit', year: 'numeric'})
  const address = [request.addressLine, request.ward, request.district, request.city].filter(Boolean).join(', ')
  const fee = Number(request.inspectionFee)
  const priorStatus = booking.status === 'REJECTED' ? 'Đã từ chối' : booking.status === 'EXPIRED' ? 'Đã hết hạn' : 'Đã kết thúc'
  const title = needsHelp ? 'Yêu cầu cần hỗ trợ phân công' : assigning ? 'Đang tự động phân công kỹ thuật viên' : 'Đang tìm kỹ thuật viên phù hợp'
  const detail = needsHelp
    ? 'Chưa tìm được kỹ thuật viên đủ điều kiện. Yêu cầu đã được chuyển đến quản trị viên hỗ trợ.'
    : assigning
      ? 'FixLink đang kiểm tra và phân công kỹ thuật viên đủ điều kiện cho yêu cầu của bạn.'
      : 'Yêu cầu đang mở cho các kỹ thuật viên phù hợp chủ động nhận việc.'

  return <div className={styles.summary}>
    <div className={styles.heading}>
      <h1>{title}</h1>
      <p>{booking.status === 'REJECTED' ? 'Kỹ thuật viên ưu tiên đã từ chối.' : booking.status === 'EXPIRED' ? 'Lời mời ưu tiên đã hết hạn.' : 'Lời mời trước đó đã kết thúc.'} Yêu cầu của bạn vẫn đang được xử lý.</p>
    </div>

    <section className={styles.card} aria-labelledby="open-assignment-progress">
      <div className={styles.cardHeading}>
        <h2 id="open-assignment-progress">Tiến trình phân công</h2>
        <Button type="text" icon={<ReloadOutlined/>} onClick={onRefresh}>Làm mới</Button>
      </div>
      <ol className={styles.steps} aria-label="Tiến trình phân công">
        <li className={styles.ended}>
          <span className={styles.stepNumber}>1</span>
          <strong>Mời KTV ưu tiên</strong><small>{priorStatus}</small>
        </li>
        <li className={assigning || needsHelp ? styles.ended : styles.active} aria-current={!assigning && !needsHelp ? 'step' : undefined}>
          <span className={styles.stepNumber}>2</span>
          <strong>Chờ KTV phù hợp nhận việc</strong><small>{assigning || needsHelp ? 'Đã chuyển bước' : 'Đang diễn ra'}</small>
        </li>
        <li className={assigning || needsHelp ? styles.active : undefined} aria-current={assigning || needsHelp ? 'step' : undefined}>
          <span className={styles.stepNumber}>3</span>
          <strong>{needsHelp ? 'Admin hỗ trợ' : 'Tự động phân công'}</strong><small>{needsHelp ? 'Cần hỗ trợ' : assigning ? 'Đang xử lý' : 'Nếu chưa có người nhận'}</small>
        </li>
      </ol>
      <div className={`${styles.notice} ${needsHelp ? styles.needsHelp : ''}`} role="status">
        <p><InfoCircleOutlined/><span>{detail}</span></p>
        {!assigning && !needsHelp && auto && validDate(auto) && <p className={styles.autoTime}><ClockCircleOutlined/><span>Mốc tự động phân công: <strong>{time(auto)}, {fullDate(auto)}</strong> nếu chưa có KTV nhận việc.</span></p>}
        {needsHelp && request.assignmentFailureReason && <p>{request.assignmentFailureReason}</p>}
      </div>
    </section>

    <section className={styles.card} aria-labelledby="open-assignment-request">
      <div className={styles.cardHeading}>
        <h2 id="open-assignment-request">Thông tin yêu cầu sửa chữa</h2>
        <span className={styles.status}><i aria-hidden="true"/>{needsHelp ? 'Cần hỗ trợ' : 'Đang xử lý'}</span>
      </div>
      <div className={styles.identity}><small>{request.code}</small><h3>{request.title}</h3></div>
      <div className={styles.details}>
        <div><span><CalendarOutlined/> Lịch hẹn mong muốn</span><strong>{validDate(start) ? <>{time(start)}{validDate(end) && <> – {time(end)}</>}<br/>{fullDate(start)}{validDate(end) && fullDate(end) !== fullDate(start) && <> – {fullDate(end)}</>}</> : '—'}</strong></div>
        <div><span><EnvironmentOutlined/> Địa điểm sửa chữa</span><strong>{address || '—'}</strong></div>
      </div>
      {request.description && <details className={styles.description}><summary>Mô tả sự cố</summary><p>{request.description}</p></details>}
      <div className={styles.fee}><span>Phí kiểm tra tại nhà</span><strong>{Number.isFinite(fee) ? new Intl.NumberFormat('vi-VN').format(fee) + 'đ' : '—'}</strong></div>
      <div className={styles.previous}>
        <TechnicianAvatar avatarUrl={booking.technician.user.avatarUrl} name={booking.technician.user.fullName}/>
        <div><small>Kỹ thuật viên đã mời</small><strong>{booking.technician.user.fullName}</strong></div>
        <span>{priorStatus}</span>
      </div>
      <footer className={styles.actions}>
        {onCancel && <Button danger className={styles.cancel} onClick={onCancel}>Hủy yêu cầu</Button>}
        <div><Button icon={<CalendarOutlined/>} onClick={onReschedule}>Đổi lịch hẹn</Button><Button type="primary" icon={<ReloadOutlined/>} onClick={onRefresh}>Kiểm tra trạng thái</Button></div>
      </footer>
    </section>
    <div className={styles.bottom}><span><ReloadOutlined/> Tự động cập nhật trạng thái</span><Button type="text" onClick={onOverview}>Về tổng quan</Button></div>
  </div>
}
