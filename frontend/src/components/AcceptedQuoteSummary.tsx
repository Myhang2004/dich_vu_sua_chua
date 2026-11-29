import {CheckCircleOutlined,CheckOutlined,DownOutlined,FileTextOutlined,HistoryOutlined} from '@ant-design/icons'
import {Button} from 'antd'
import type {Booking} from '../features/booking/booking.api'
import type {Quotation} from '../features/quotation/quotation.api'
import {HomeApplianceIcon} from './HomeApplianceIcon'
import {applianceKind,requestHeading} from '../features/service-request/dashboard-presentation'
import styles from './AcceptedQuoteSummary.module.scss'

export function AcceptedQuoteSummary({booking,quotation,onHistory,onOverview}:{booking:Booking;quotation:Quotation;onHistory():void;onOverview():void}){
 const money=(value:string|number)=>Number(value).toLocaleString('vi-VN')+'đ';
 const start=new Date(booking.scheduledStartAt),end=new Date(booking.scheduledEndAt),time=(date:Date)=>date.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
 return <div className={styles.panel}>
  <div className={styles.heading}><span><CheckCircleOutlined/></span><h1>Báo giá đã được chấp nhận</h1><p>Chờ kỹ thuật viên bắt đầu sửa chữa.</p></div>
  <ol className={styles.progress} aria-label="Tiến trình sửa chữa"><li aria-current="step"><span><CheckOutlined/></span><small>Đã duyệt</small></li>{['Sửa chữa','Xác nhận hoàn tất','Thanh toán'].map((label,index)=><li key={label}><span>{index+2}</span><small>{label}</small></li>)}</ol>
  <details className={styles.request}><summary><span className={styles.deviceIcon}><HomeApplianceIcon kind={applianceKind(requestHeading(booking.serviceRequest.title).device)} size={25}/></span><span><strong>{booking.serviceRequest.title}</strong><small>Kỹ thuật viên: {booking.technician.user.fullName}</small></span><DownOutlined/></summary><dl><div><dt>Mã yêu cầu</dt><dd>{booking.serviceRequest.code}</dd></div><div><dt>Lịch sửa chữa</dt><dd>{time(start)} – {time(end)}, {start.toLocaleDateString('vi-VN')}</dd></div><div><dt>Địa chỉ</dt><dd>{[booking.serviceRequest.addressLine,booking.serviceRequest.ward,booking.serviceRequest.district,booking.serviceRequest.city].filter(Boolean).join(', ')}</dd></div>{booking.serviceRequest.addressNote&&<div><dt>Ghi chú</dt><dd>{booking.serviceRequest.addressNote}</dd></div>}<div><dt>Người liên hệ</dt><dd>{booking.serviceRequest.contactName} · {booking.serviceRequest.contactPhone}</dd></div></dl></details>
  <div className={styles.quoteTitle}><h2>Báo giá đã duyệt</h2><span>Phiên bản {quotation.version}</span></div>
  <dl className={styles.items}>{quotation.items.map(item=><div key={item.id}><dt>{item.name}<small>{Number(item.quantity)} {item.unit} × {money(item.unitPrice)}</small></dt><dd>{money(item.lineTotal)}</dd></div>)}{Number(quotation.laborCost)>0&&<div><dt>Công sửa chữa</dt><dd>{money(quotation.laborCost)}</dd></div>}{Number(quotation.additionalCost)>0&&<div><dt>Chi phí khác</dt><dd>{money(quotation.additionalCost)}</dd></div>}</dl>
  <div className={styles.total}><strong>Chi phí đã thống nhất</strong><b>{money(quotation.totalAmount)}</b></div>
  <details className={styles.diagnosis}><summary><FileTextOutlined/> Kết luận và phương án sửa chữa <DownOutlined/></summary><dl><dt>Kết luận kiểm tra</dt><dd>{quotation.diagnostic.diagnosis}</dd><dt>Phương án sửa chữa</dt><dd>{quotation.diagnostic.recommendedSolution}</dd>{quotation.note&&<><dt>Ghi chú</dt><dd>{quotation.note}</dd></>}{quotation.technicianResponse&&<><dt>Phản hồi kỹ thuật viên</dt><dd>{quotation.technicianResponse}</dd></>}</dl></details>
  <footer><Button type="text" icon={<HistoryOutlined/>} onClick={onHistory}>Lịch sử báo giá</Button><Button type="primary" onClick={onOverview}>Về tổng quan</Button></footer>
 </div>
}
