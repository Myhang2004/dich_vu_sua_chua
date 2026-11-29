import {DownOutlined,WalletOutlined} from '@ant-design/icons'
import {Button} from 'antd'
import type {Booking} from '../features/booking/booking.api'
import {RepairPaymentPanel,type RepairPaymentState} from './RepairPaymentPanel'
import {HomeApplianceIcon} from './HomeApplianceIcon'
import {applianceKind,requestHeading} from '../features/service-request/dashboard-presentation'
import base from './AcceptedQuoteSummary.module.scss'
import styles from './RepairPaymentSummary.module.scss'

export function RepairPaymentSummary({booking,onChange,onOverview}:{booking:Booking;onChange(state:RepairPaymentState):void;onOverview():void}){
 const time=(value:string)=>new Date(value).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
 return <div className={`${base.panel} ${styles.panel}`}><div className={base.heading}><span><WalletOutlined/></span><h1>Thanh toán dịch vụ</h1><p>Sửa chữa đã hoàn tất</p></div><details className={base.request}><summary><span className={base.deviceIcon}><HomeApplianceIcon kind={applianceKind(requestHeading(booking.serviceRequest.title).device)} size={25}/></span><span><strong>{booking.serviceRequest.title}</strong><small>Kỹ thuật viên: {booking.technician.user.fullName}</small></span><DownOutlined/></summary><dl><div><dt>Mã yêu cầu</dt><dd>{booking.serviceRequest.code}</dd></div><div><dt>Lịch sửa chữa</dt><dd>{time(booking.scheduledStartAt)} – {time(booking.scheduledEndAt)}, {new Date(booking.scheduledStartAt).toLocaleDateString('vi-VN')}</dd></div><div><dt>Địa chỉ</dt><dd>{[booking.serviceRequest.addressLine,booking.serviceRequest.ward,booking.serviceRequest.district,booking.serviceRequest.city].filter(Boolean).join(', ')}</dd></div>{booking.serviceRequest.addressNote&&<div><dt>Ghi chú</dt><dd>{booking.serviceRequest.addressNote}</dd></div>}<div><dt>Người liên hệ</dt><dd>{booking.serviceRequest.contactName} · {booking.serviceRequest.contactPhone}</dd></div></dl></details><RepairPaymentPanel compact requestId={booking.serviceRequest.id} onChange={onChange}/><div className={styles.overview}><Button type="text" onClick={onOverview}>Về tổng quan</Button></div></div>
}
