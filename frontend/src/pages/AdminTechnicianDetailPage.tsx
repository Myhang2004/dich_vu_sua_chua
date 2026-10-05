import { ArrowLeftOutlined, CalendarOutlined, EnvironmentOutlined, MailOutlined, PhoneOutlined, StarFilled, ToolOutlined, UserOutlined } from '@ant-design/icons'
import { Alert, Button, Descriptions, Spin, Tag } from 'antd'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { getAdminTechnician, type AdminTechnicianDetail } from '../features/admin/admin.api'
import styles from './AdminTechnicianDetailPage.module.scss'

const days=['Chủ nhật','Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy']
const levels:Record<string,string>={BASIC:'Cơ bản',INTERMEDIATE:'Trung cấp',ADVANCED:'Nâng cao',EXPERT:'Chuyên gia'}
const workingStatuses:Record<string,string>={AVAILABLE:'Sẵn sàng nhận việc',BUSY:'Đang bận',OFFLINE:'Ngoại tuyến'}

function skillApproval(status:AdminTechnicianDetail['approvalStatus'],approved:boolean){
  if(status==='PENDING')return{label:'Chờ duyệt',color:'gold'}
  if(status==='REJECTED')return{label:'Chưa duyệt',color:'error'}
  return approved?{label:'Đã duyệt cùng hồ sơ',color:'success'}:{label:'Chờ duyệt',color:'gold'}
}

export function AdminTechnicianDetailPage(){
  const{id}=useParams();const navigate=useNavigate();const[data,setData]=useState<AdminTechnicianDetail>();const[error,setError]=useState('')
  useEffect(()=>{if(!id)return;void getAdminTechnician(id).then(setData).catch((reason)=>setError(apiErrorMessage(reason)))},[id])
  if(error)return <div className={styles.state}><Alert type="error" showIcon message={error}/><Button onClick={()=>navigate('/admin/technicians')}>Quay lại danh sách</Button></div>
  if(!data)return <div className={styles.state}><Spin size="large"/></div>
  const approval=data.approvalStatus==='APPROVED'?{text:'Đã duyệt',color:'success'}:data.approvalStatus==='PENDING'?{text:'Chờ duyệt',color:'gold'}:{text:'Đã từ chối',color:'error'}

  return <div className={styles.page}>
    <header><div><button onClick={()=>navigate('/admin/technicians')}><ArrowLeftOutlined/> Danh sách KTV</button><strong><span><ToolOutlined/></span>Chi tiết hồ sơ</strong><i/></div></header>
    <main>
      <section className={styles.profile}><div className={styles.avatar}>{data.user.fullName.trim().charAt(0).toUpperCase()}</div><div><div className={styles.title}><h1>{data.user.fullName}</h1><Tag color={approval.color}>{approval.text}</Tag><Tag color={data.user.status==='ACTIVE'?'success':'error'}>{data.user.status==='ACTIVE'?'Tài khoản hoạt động':'Tài khoản tạm ngưng'}</Tag></div><p><MailOutlined/> {data.user.email} {data.user.phone&&<><span>·</span><PhoneOutlined/> {data.user.phone}</>}</p></div></section>
      <section className={styles.stats}><article><StarFilled/><b>{Number(data.averageRating).toFixed(1)}/5</b><span>{data.reviewCount} lượt đánh giá</span></article><article><ToolOutlined/><b>{data.completedJobCount}</b><span>Công việc hoàn thành</span></article><article><UserOutlined/><b>{data.experienceYears} năm</b><span>Kinh nghiệm</span></article><article><EnvironmentOutlined/><b>{data.serviceRadiusKm} km</b><span>Bán kính phục vụ</span></article></section>
      <div className={styles.grid}>
        <section className={styles.card}><h2>Thông tin hồ sơ</h2><Descriptions column={1} size="small"><Descriptions.Item label="Giới thiệu">{data.bio||'Chưa cập nhật'}</Descriptions.Item><Descriptions.Item label="Trạng thái làm việc">{workingStatuses[data.workingStatus]||data.workingStatus}</Descriptions.Item><Descriptions.Item label="Ngày tham gia">{new Date(data.user.createdAt).toLocaleDateString('vi-VN')}</Descriptions.Item><Descriptions.Item label="Đăng nhập gần nhất">{data.user.lastLoginAt?new Date(data.user.lastLoginAt).toLocaleString('vi-VN'):'Chưa đăng nhập'}</Descriptions.Item></Descriptions></section>
        <section className={styles.card}><h2>Kỹ năng chuyên môn</h2>{data.skills.length?<div className={styles.skills}>{data.skills.map((item)=>{const state=skillApproval(data.approvalStatus,item.isVerified);return <div key={item.skill.id}><div><b>{item.skill.name}</b><Tag color={state.color}>{state.label}</Tag></div><p>{levels[item.proficiencyLevel]||item.proficiencyLevel} · {item.experienceYears} năm kinh nghiệm</p></div>})}</div>:<p className={styles.muted}>Chưa cập nhật kỹ năng.</p>}</section>
        <section className={`${styles.card} ${styles.wide}`}><h2><CalendarOutlined/> Lịch làm việc</h2>{data.schedules.length?<div className={styles.schedule}>{data.schedules.map((item)=><div key={item.id}><b>{days[item.dayOfWeek]}</b><span>{item.startTime.slice(11,16)} – {item.endTime.slice(11,16)}</span></div>)}</div>:<p className={styles.muted}>Kỹ thuật viên chưa thiết lập lịch làm việc.</p>}</section>
        <section className={`${styles.card} ${styles.wide}`}><h2>Chứng chỉ và giấy tờ</h2><div className={styles.future}>Chức năng tải lên và xác minh chứng chỉ được định hướng phát triển ở phiên bản tiếp theo.</div></section>
      </div>
    </main>
  </div>
}
