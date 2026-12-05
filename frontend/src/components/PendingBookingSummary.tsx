import { TechnicianAvatar } from './TechnicianAvatar'
import {CalendarOutlined,CheckCircleOutlined,CheckOutlined,ClockCircleOutlined,EnvironmentOutlined,InfoCircleOutlined,PhoneOutlined,ReloadOutlined,ScheduleOutlined} from '@ant-design/icons'
import {Button} from 'antd'
import {useEffect,useState} from 'react'
import type {Booking} from '../features/booking/booking.api'
import styles from './PendingBookingSummary.module.scss'

export function PendingBookingSummary({booking,onReschedule,onOverview,onCancel}:{booking:Booking;onReschedule():void;onOverview():void;onCancel?:()=>void}){
 const [now,setNow]=useState(()=>Date.now());
 const confirmed=booking.status==='ACCEPTED';
 useEffect(()=>{if(confirmed)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[booking.responseDeadlineAt,confirmed]);
 const deadline=new Date(booking.responseDeadlineAt),created=new Date(booking.createdAt),start=new Date(booking.scheduledStartAt),end=new Date(booking.scheduledEndAt);
 const seconds=Math.max(0,Math.ceil((deadline.getTime()-now)/1000)),valid=Number.isFinite(seconds);
 const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),rest=seconds%60;
 const countdown=valid?(hours?`${hours}:`:'')+`${String(minutes).padStart(2,'0')}:${String(rest).padStart(2,'0')}`:'—';
 const duration=deadline.getTime()-created.getTime(),showProgress=Number.isFinite(duration)&&duration>0;
 const remaining=Math.min(100,Math.max(0,(deadline.getTime()-now)/duration*100));
 const time=(date:Date)=>date.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
 const auto=booking.serviceRequest.autoAssignAt?new Date(booking.serviceRequest.autoAssignAt):undefined;
 const preferred=!booking.assignmentSource||booking.assignmentSource==='PREFERRED';
 const source=booking.assignmentSource==='AUTO'?'Hệ thống phân công':booking.assignmentSource==='ADMIN'?'Admin phân công':booking.assignmentSource==='CLAIM'?'Kỹ thuật viên chủ động nhận việc':'Kỹ thuật viên bạn đã chọn';
 const completedLabels=preferred?['Đã gửi lời mời','KTV đã phản hồi','Đã xác nhận lịch']:booking.assignmentSource==='CLAIM'?['Đã mở công việc','KTV đã nhận việc','Đã xác nhận lịch']:['Đã tìm KTV phù hợp',booking.assignmentSource==='ADMIN'?'Admin đã phân công':'Hệ thống đã phân công','Đã xác nhận lịch'];
 return <div className={`${styles.summary} ${confirmed?styles.confirmed:''}`}>
  <div className={styles.heading}><span>{confirmed?<CheckCircleOutlined/>:<ClockCircleOutlined/>}</span><h1>{confirmed?'Lịch sửa chữa đã được xác nhận!':'Đang chờ kỹ thuật viên xác nhận'}</h1><p>{confirmed?'Kỹ thuật viên sẽ đến hỗ trợ bạn theo lịch đã hẹn.':'Lời mời của bạn đã được gửi thành công.'}</p></div>
  <div className={styles.identity}><small>{booking.serviceRequest.code}</small><strong>{booking.serviceRequest.title}</strong></div>
  <div className={styles.technician}><TechnicianAvatar avatarUrl={booking.technician.user.avatarUrl} name={booking.technician.user.fullName}/><div><small>{confirmed?'Kỹ thuật viên phụ trách':'Kỹ thuật viên ưu tiên'}</small><h2>{booking.technician.user.fullName}</h2>{confirmed&&<p className={styles.source}>{source}</p>}</div></div>
  <div className={styles.details}><div><span><CalendarOutlined/> {confirmed?'Lịch sửa chữa':'Thời gian mong muốn'}</span><strong>{start.toLocaleDateString('vi-VN')}</strong><p>{time(start)} – {time(end)}</p></div><div><span><EnvironmentOutlined/> Địa chỉ sửa chữa</span><strong>{[booking.serviceRequest.addressLine,booking.serviceRequest.ward,booking.serviceRequest.district,booking.serviceRequest.city].filter(Boolean).join(', ')}</strong></div></div>
  {confirmed?<><div className={styles.contact}><span><PhoneOutlined/> Người liên hệ</span><strong>{booking.serviceRequest.contactName} · {booking.serviceRequest.contactPhone}</strong></div><div className={styles.guidance}><InfoCircleOutlined/><div><h3>Bạn cần làm gì tiếp theo?</h3><p>Vui lòng có mặt tại địa chỉ sửa chữa vào thời gian đã hẹn. Bạn có thể theo dõi tiến độ công việc trên FixLink.</p></div></div></>:<div className={styles.countdown}><span>{seconds>0?'Thời gian chờ phản hồi còn lại':'Đang cập nhật trạng thái'}</span><strong role="timer" aria-label="Thời gian còn lại">{countdown}</strong><small>Hạn xác nhận: {time(deadline)} ngày {deadline.toLocaleDateString('vi-VN')}</small>{showProgress&&<div className={styles.track} aria-hidden="true"><div style={{width:`${remaining}%`}}/></div>}<p>{seconds>0?'Nếu hết thời gian chờ, FixLink sẽ tiếp tục quy trình tìm kỹ thuật viên khác.':'Đã đến hạn phản hồi. Trạng thái sẽ được cập nhật từ hệ thống.'}</p></div>}
  <div className={styles.progress}><div className={styles.progressCard}><h3>Tiến trình phân công</h3><ol className={styles.horizontalSteps} aria-label="Tiến trình phân công">{confirmed?completedLabels.map(label=><li key={label}><span className={styles.stepIcon}><CheckOutlined/></span><span>{label}</span></li>):<><li><span className={styles.stepIcon}><CheckOutlined/></span><span>Đã gửi lời mời</span></li><li aria-current="step"><span className={styles.stepIcon}><ClockCircleOutlined/></span><span>Chờ KTV phản hồi</span></li><li><span className={styles.stepIcon}><ScheduleOutlined/></span><span>Chờ xác nhận lịch</span></li></>}</ol></div>{auto&&!confirmed&&<p><InfoCircleOutlined/><span>{auto>deadline?<>Nếu chưa có người nhận việc, hệ thống dự kiến tự phân công lúc <b>{time(auto)} ngày {auto.toLocaleDateString('vi-VN')}</b>.</>:'Nếu KTV ưu tiên không nhận đúng hạn, hệ thống sẽ tự phân công KTV đủ điều kiện.'}</span></p>}</div>
  <footer><span><ReloadOutlined/> Tự động cập nhật trạng thái</span><div>{onCancel&&<Button className={styles.cancelButton} danger onClick={onCancel}>Hủy yêu cầu</Button>}<Button onClick={onReschedule}>Đổi lịch hẹn</Button><Button type="primary" onClick={onOverview}>Về tổng quan</Button></div></footer>
 </div>
}
