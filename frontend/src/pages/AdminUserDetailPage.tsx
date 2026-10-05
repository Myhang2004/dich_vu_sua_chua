import { ArrowLeftOutlined, CalendarOutlined, CheckCircleOutlined, ClockCircleOutlined, CloseCircleOutlined, FileTextOutlined, MailOutlined, PhoneOutlined, StarFilled, TeamOutlined } from '@ant-design/icons'
import { Alert, Button, Empty, Spin, Tag } from 'antd'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { getAdminCustomer, type AdminCustomerDetail } from '../features/admin/admin.api'
import styles from './AdminUserDetailPage.module.scss'

const requestStatuses:Record<string,{label:string;color:string}>={
  PENDING:{label:'Chờ xử lý',color:'default'},MATCHING:{label:'Đang ghép kỹ thuật viên',color:'processing'},AWAITING_BOOKING_CONFIRMATION:{label:'Chờ kỹ thuật viên xác nhận',color:'gold'},ASSIGNED:{label:'Đã phân công',color:'cyan'},TRAVELING:{label:'Kỹ thuật viên đang di chuyển',color:'blue'},INSPECTING:{label:'Đang kiểm tra',color:'geekblue'},AWAITING_QUOTE_APPROVAL:{label:'Chờ duyệt báo giá',color:'orange'},QUOTE_APPROVED:{label:'Đã duyệt báo giá',color:'lime'},REPAIRING:{label:'Đang sửa chữa',color:'processing'},AWAITING_CUSTOMER_CONFIRMATION:{label:'Chờ xác nhận hoàn thành',color:'purple'},COMPLETED:{label:'Hoàn thành',color:'success'},CANCELLED:{label:'Đã hủy',color:'error'},NO_TECHNICIAN_FOUND:{label:'Chưa tìm thấy kỹ thuật viên',color:'warning'},
}

export function AdminUserDetailPage(){
  const{id}=useParams();const navigate=useNavigate();const[data,setData]=useState<AdminCustomerDetail>();const[error,setError]=useState('')
  useEffect(()=>{if(!id)return;void getAdminCustomer(id).then(setData).catch((reason)=>setError(apiErrorMessage(reason)))},[id])
  if(error)return <div className={styles.state}><Alert type="error" showIcon message={error}/><Button onClick={()=>navigate('/admin/users')}>Quay lại danh sách</Button></div>
  if(!data)return <div className={styles.state}><Spin size="large"/></div>
  const account=data.status==='ACTIVE'?{label:'Đang hoạt động',color:'success'}:data.status==='BLOCKED'?{label:'Tạm khóa',color:'error'}:{label:'Ngừng hoạt động',color:'default'}
  return <div className={styles.page}>
    <header><div><button onClick={()=>navigate('/admin/users')}><ArrowLeftOutlined/> Danh sách khách hàng</button><strong><span><TeamOutlined/></span>Chi tiết khách hàng</strong><i/></div></header>
    <main>
      <section className={styles.profile}><div className={styles.avatar}>{data.fullName.trim().charAt(0).toUpperCase()}</div><div><div className={styles.title}><h1>{data.fullName}</h1><Tag color={account.color}>{account.label}</Tag>{data.emailVerifiedAt&&<Tag color="success">Email đã xác nhận</Tag>}</div><p><MailOutlined/> {data.email}{data.phone&&<><span>·</span><PhoneOutlined/> {data.phone}</>}</p></div></section>
      <section className={styles.stats}><article><FileTextOutlined/><b>{data.statistics.totalRequests}</b><span>Tổng yêu cầu</span></article><article><ClockCircleOutlined/><b>{data.statistics.activeRequests}</b><span>Đang hoạt động</span></article><article><CheckCircleOutlined/><b>{data.statistics.completedRequests}</b><span>Đã hoàn thành</span></article><article><CloseCircleOutlined/><b>{data.statistics.cancelledRequests}</b><span>Đã hủy</span></article><article><StarFilled/><b>{data.statistics.reviews}</b><span>Lượt đánh giá</span></article></section>
      <section className={styles.info}><h2>Thông tin tài khoản</h2><div><p><span>Ngày tham gia</span><b>{new Date(data.createdAt).toLocaleDateString('vi-VN')}</b></p><p><span>Đăng nhập gần nhất</span><b>{data.lastLoginAt?new Date(data.lastLoginAt).toLocaleString('vi-VN'):'Chưa đăng nhập'}</b></p><p><span>Xác nhận email</span><b>{data.emailVerifiedAt?new Date(data.emailVerifiedAt).toLocaleString('vi-VN'):'Chưa xác nhận'}</b></p></div></section>
      <section className={styles.history}><div className={styles.sectionTitle}><div><h2>Lịch sử yêu cầu</h2><p>Hiển thị tối đa 20 yêu cầu gần nhất của khách hàng.</p></div><b>{data.serviceRequests.length} yêu cầu</b></div>
        {data.serviceRequests.length===0?<Empty description="Khách hàng chưa tạo yêu cầu sửa chữa"/>:<div className={styles.requests}>{data.serviceRequests.map((request)=>{const status=requestStatuses[request.status]??{label:request.status,color:'default'};return <article key={request.id}><div className={styles.requestHead}><div><small>{request.code}</small><h3>{request.title}</h3></div><Tag color={status.color}>{status.label}</Tag></div><div className={styles.meta}><span><CalendarOutlined/> {new Date(request.createdAt).toLocaleString('vi-VN')}</span><span>Thiết bị: <b>{request.deviceType.name}</b></span><span>Kỹ thuật viên: <b>{request.assignedTechnician?.fullName??'Chưa phân công'}</b></span>{request.priority==='URGENT'&&<Tag color="red">Cần sửa gấp</Tag>}</div>{request.review&&<div className={styles.review}><StarFilled/> <b>{request.review.rating}/5</b><span>{request.review.comment||'Khách hàng không để lại nhận xét.'}</span></div>}</article>})}</div>}
      </section>
    </main>
  </div>
}
