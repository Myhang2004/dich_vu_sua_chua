import {DownOutlined,FileTextOutlined,HistoryOutlined,InfoCircleOutlined} from '@ant-design/icons'
import {Button} from 'antd'
import type {Booking} from '../features/booking/booking.api'
import type {Quotation} from '../features/quotation/quotation.api'
import {HomeApplianceIcon} from './HomeApplianceIcon'
import {applianceKind,requestHeading} from '../features/service-request/dashboard-presentation'
import styles from './QuoteApprovalSummary.module.scss'

export function QuoteApprovalSummary({booking,quotation,busy,onAccept,onAdjust,onDecline,onHistory,onOverview}:{booking:Booking;quotation:Quotation;busy:boolean;onAccept():void;onAdjust():void;onDecline():void;onHistory():void;onOverview():void}){
 const money=(value:string|number)=>Number(value).toLocaleString('vi-VN')+'đ';
 const start=new Date(booking.scheduledStartAt),end=new Date(booking.scheduledEndAt);
 const time=(date:Date)=>date.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
 return <div className={styles.panel}>
  <div className={styles.heading}><span className={styles.headingIcon}><FileTextOutlined/></span><h1>Chờ bạn xác nhận báo giá</h1><p>Kỹ thuật viên đã kiểm tra thiết bị và gửi báo giá sửa chữa.</p></div>
  <details className={styles.request}><summary><span className={styles.icon}><HomeApplianceIcon kind={applianceKind(requestHeading(booking.serviceRequest.title).device)} size={25}/></span><span className={styles.requestTitle}><strong>{booking.serviceRequest.title}</strong><small>Kỹ thuật viên: {booking.technician.user.fullName}</small></span><span className={styles.detailToggle}>Chi tiết yêu cầu <DownOutlined/></span></summary><dl><div><dt>Mã yêu cầu</dt><dd>{booking.serviceRequest.code}</dd></div><div><dt>Lịch sửa chữa</dt><dd>{time(start)} – {time(end)}, {start.toLocaleDateString('vi-VN')}</dd></div><div><dt>Địa chỉ</dt><dd>{[booking.serviceRequest.addressLine,booking.serviceRequest.ward,booking.serviceRequest.district,booking.serviceRequest.city].filter(Boolean).join(', ')}</dd></div>{booking.serviceRequest.addressNote&&<div><dt>Ghi chú địa chỉ</dt><dd>{booking.serviceRequest.addressNote}</dd></div>}<div><dt>Người liên hệ</dt><dd>{booking.serviceRequest.contactName} · {booking.serviceRequest.contactPhone}</dd></div></dl></details>
  <div className={styles.quoteHeading}><div><h2>Báo giá sửa chữa</h2><small>Phiên bản {quotation.version}</small></div><Button type="text" icon={<HistoryOutlined/>} onClick={onHistory}>Lịch sử báo giá</Button></div>
  <dl className={styles.diagnosis}><dt>Kết luận kiểm tra</dt><dd>{quotation.diagnostic.diagnosis}</dd><dt>Phương án sửa chữa</dt><dd>{quotation.diagnostic.recommendedSolution}</dd></dl>
  <div className={styles.tableWrap}><table><thead><tr><th scope="col">Hạng mục</th><th scope="col">SL</th><th scope="col">Thành tiền</th></tr></thead><tbody>{quotation.items.map(item=><tr key={item.id}><td>{item.name}<small>{item.unit} · {money(item.unitPrice)}/{item.unit}</small></td><td>{Number(item.quantity)}</td><td>{money(item.lineTotal)}</td></tr>)}{Number(quotation.laborCost)>0&&<tr><td>Công sửa chữa</td><td>—</td><td>{money(quotation.laborCost)}</td></tr>}{Number(quotation.additionalCost)>0&&<tr><td>Chi phí khác</td><td>—</td><td>{money(quotation.additionalCost)}</td></tr>}</tbody></table></div>
  {quotation.note&&<p className={styles.note}>Ghi chú: {quotation.note}</p>}{quotation.technicianResponse&&<p className={styles.note}>Phản hồi của kỹ thuật viên: {quotation.technicianResponse}</p>}
  <div className={styles.total}><strong>Tổng dự kiến</strong><b>{money(quotation.totalAmount)}</b></div>
  <p className={styles.policy}><InfoCircleOutlined/><span>Nếu không tiếp tục sửa chữa, bạn vẫn cần thanh toán phí kiểm tra {money(booking.serviceRequest.inspectionFee)} đã được thông báo.</span></p>
  <div className={styles.actions}><Button className={styles.accept} type="primary" loading={busy} onClick={onAccept}>Chấp nhận báo giá</Button><div><Button onClick={onAdjust}>Yêu cầu điều chỉnh</Button><Button danger onClick={onDecline}>Không tiếp tục sửa chữa</Button></div></div>
  <div className={styles.overview}><Button type="text" onClick={onOverview}>Về tổng quan</Button></div>
 </div>
}
