import {TechnicianAvatar} from './TechnicianAvatar'
import {Button} from 'antd'
import type {Booking} from '../features/booking/booking.api'
import {InspectionBankTransfer} from './InspectionBankTransfer'
import styles from './InspectionPaymentSummary.module.scss'

export function InspectionPaymentSummary({booking,onPaid,onHistory,onOverview}:{booking:Booking;onPaid():void;onHistory():void;onOverview():void}){
 const request=booking.serviceRequest
 return <section className={styles.panel}>
  <div className={styles.heading}><h1>Thanh toán phí kiểm tra</h1><p>Không tiếp tục sửa chữa thiết bị</p></div>
  <div className={styles.summary}>
   <div className={styles.technician}><TechnicianAvatar avatarUrl={booking.technician.user.avatarUrl} name={booking.technician.user.fullName}/><div><span>Kỹ thuật viên phụ trách</span><strong>{booking.technician.user.fullName}</strong><p>{request.title}</p></div></div>
   <div className={styles.reason}><span>Lý do không tiếp tục</span><strong>{request.repairDeclinedReason||'Không tiếp tục sửa chữa'}</strong></div>
  </div>
  <InspectionBankTransfer compact paypalInspection requestId={request.id} onPaid={onPaid}/>
  <p className={styles.policy}>Chỉ thu phí kiểm tra đã thực hiện; không thu tiền linh kiện hoặc dịch vụ sửa chữa chưa thực hiện.</p>
  <footer><Button type="text" onClick={onHistory}>Lịch sử báo giá</Button><Button type="text" onClick={onOverview}>Về tổng quan</Button></footer>
 </section>
}
