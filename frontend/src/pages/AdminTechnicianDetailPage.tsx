import { TechnicianAvatar } from '../components/TechnicianAvatar'
import { ArrowLeftOutlined, CalendarOutlined, CheckCircleOutlined, CheckOutlined, ClockCircleOutlined, EnvironmentOutlined, IdcardOutlined, MailOutlined, PhoneOutlined, StarOutlined, ToolOutlined } from '@ant-design/icons'
import { Alert, Button, Spin, Tag } from 'antd'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { AdminLayout } from '../components/AdminLayout'
import { HomeApplianceIcon } from '../components/HomeApplianceIcon'
import { getAdminTechnician, type AdminTechnicianDetail } from '../features/admin/admin.api'
import { applianceKind } from '../features/service-request/dashboard-presentation'
import styles from './AdminTechnicianDetailPage.module.scss'
import { TechnicianVettingPanel } from '../components/TechnicianVettingPanel'
import { useVettingEnabled } from '../features/technician/useVettingEnabled'

const days=['Chủ nhật','Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy']
const week=[1,2,3,4,5,6,0]
const dayLabels=['T2','T3','T4','T5','T6','T7','CN']
const levels:Record<string,string>={BASIC:'Cơ bản',INTERMEDIATE:'Trung cấp',ADVANCED:'Nâng cao',EXPERT:'Chuyên gia'}
const workingStatuses:Record<string,string>={AVAILABLE:'Sẵn sàng nhận việc',BUSY:'Đang bận',OFFLINE:'Ngoại tuyến'}
const date=(value:string)=>new Date(value).toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric'})
const time=(value:string)=>new Date(value).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})
function skillApproval(status:AdminTechnicianDetail['approvalStatus'],approved:boolean){
  if(status==='PENDING')return{label:'Chờ duyệt',color:'gold'}
  if(status==='REJECTED')return{label:'Chưa duyệt',color:'error'}
  return approved?{label:'Đã duyệt cùng hồ sơ',color:'success'}:{label:'Chờ duyệt',color:'gold'}
}

export function AdminTechnicianDetailPage(){
  const vettingEnabled=useVettingEnabled()
  const {id}=useParams()
  const navigate=useNavigate()
  const [data,setData]=useState<AdminTechnicianDetail>()
  const [error,setError]=useState('')
  const [revision,setRevision]=useState(0)
  useEffect(()=>{
    if(!id)return
    let current=true
    setError('')
    void getAdminTechnician(id).then(value=>{if(current)setData(value)}).catch(reason=>{if(current)setError(apiErrorMessage(reason))})
    return()=>{current=false}
  },[id,revision])
  if(error)return <AdminLayout active="technicians"><div className={styles.state}><Alert type="error" showIcon message={error}/><Button onClick={()=>navigate('/admin/technicians')}>Quay lại danh sách</Button></div></AdminLayout>
  if(!data||data.userId!==id)return <AdminLayout active="technicians"><div className={styles.state}><Spin size="large"/></div></AdminLayout>

  const approval=data.approvalStatus==='APPROVED'?{text:'Đã duyệt hồ sơ',color:'success'}:data.approvalStatus==='PENDING'?{text:'Chờ duyệt hồ sơ',color:'gold'}:{text:'Đã từ chối hồ sơ',color:'error'}
  const allSkillsVerified=data.skills.length>0&&data.approvalStatus==='APPROVED'&&data.skills.every(item=>item.isVerified)
  const weekly=week.map(day=>{
    const intervals=data.schedules.filter(item=>item.dayOfWeek===day).map(item=>({start:item.startTime.slice(11,16),end:item.endTime.slice(11,16)})).sort((a,b)=>a.start.localeCompare(b.start))
    return {day,intervals}
  })
  const scheduleGroups:Array<{indices:number[];hours:string}>=[]
  weekly.forEach((item,index)=>{
    if(!item.intervals.length)return
    const hours=item.intervals.map(period=>period.start+' – '+period.end).join(' · ')
    const previous=scheduleGroups.at(-1)
    if(previous&&previous.hours===hours&&previous.indices.at(-1)===index-1)previous.indices.push(index)
    else scheduleGroups.push({indices:[index],hours})
  })
  const stats=[
    {icon:<StarOutlined/>,value:Number(data.averageRating).toFixed(1)+'/5',label:data.reviewCount+' lượt đánh giá',tone:'amber'},
    {icon:<CheckCircleOutlined/>,value:data.completedJobCount,label:'Hoàn thành',tone:'green'},
    {icon:<ToolOutlined/>,value:data.experienceYears+' năm',label:'Kinh nghiệm',tone:'green'},
    {icon:<EnvironmentOutlined/>,value:data.serviceRadiusKm+' km',label:'Bán kính phục vụ',tone:'blue'}
  ]

  return <AdminLayout active="technicians">
    {vettingEnabled&&id&&<TechnicianVettingPanel key={id} ownerId={id} onChange={()=>setRevision(value=>value+1)}/>}
    <div className={styles.intro}><button onClick={()=>navigate('/admin/technicians')}><ArrowLeftOutlined/> Kỹ thuật viên <span>/ Chi tiết hồ sơ</span></button><h1>Chi tiết kỹ thuật viên</h1></div>
    <section className={styles.profile} aria-label="Hồ sơ kỹ thuật viên">
      <div className={styles.identity}>
        <TechnicianAvatar avatarUrl={data.user.avatarUrl} name={data.user.fullName}/>
        <div className={styles.contact}><h2>{data.user.fullName}</h2><a href={'mailto:'+data.user.email} title={data.user.email}><MailOutlined/><span>{data.user.email}</span></a>{data.user.phone&&<a href={'tel:'+data.user.phone}><PhoneOutlined/><span>{data.user.phone}</span></a>}</div>
        <div className={styles.approval}><Tag color={approval.color} icon={data.approvalStatus==='APPROVED'?<CheckCircleOutlined/>:undefined}>{approval.text}</Tag><span className={data.user.status==='ACTIVE'?undefined:styles.accountWarning}>{data.user.status==='ACTIVE'?'Tài khoản hoạt động':'Tài khoản tạm ngưng'}</span></div>
      </div>
      <div className={styles.stats} aria-label="Thống kê kỹ thuật viên">{stats.map(item=><article key={item.label}><span className={styles[item.tone]}>{item.icon}</span><strong>{item.value}</strong><p>{item.label}</p></article>)}</div>
    </section>
    <section className={styles.card}>
      <h2><IdcardOutlined/> Thông tin hồ sơ</h2>
      <p className={styles.bio}><span>Giới thiệu:</span> {data.bio||'Chưa cập nhật'}</p>
      <dl className={styles.accountInfo}><div><dt>Trạng thái làm việc</dt><dd className={data.workingStatus==='AVAILABLE'?styles.available:undefined}><i aria-hidden="true"/>{workingStatuses[data.workingStatus]||data.workingStatus}</dd></div><div><dt>Ngày tham gia</dt><dd>{date(data.user.createdAt)}</dd></div><div><dt>Đăng nhập gần nhất</dt><dd title={data.user.lastLoginAt?new Date(data.user.lastLoginAt).toLocaleString('vi-VN'):undefined}>{data.user.lastLoginAt?date(data.user.lastLoginAt)+' · '+time(data.user.lastLoginAt):'Chưa đăng nhập'}</dd></div></dl>
    </section>
    <section className={styles.card} aria-labelledby="technician-skills-title">
      <div className={styles.sectionHeading}><h2 id="technician-skills-title"><ToolOutlined/> Kỹ năng chuyên môn</h2><span>{data.skills.length} kỹ năng</span></div>
      {data.skills.length?<><div className={styles.tableWrap}><table className={styles.skills}><thead><tr><th scope="col">Kỹ năng</th><th scope="col">Trình độ</th><th scope="col">Kinh nghiệm</th>{!allSkillsVerified&&<th scope="col">Xác minh</th>}</tr></thead><tbody>{data.skills.map(item=>{
        const state=skillApproval(data.approvalStatus,item.isVerified)
        return <tr key={item.skill.id}><td><span className={styles.skillName}><span className={styles.deviceIcon}><HomeApplianceIcon kind={applianceKind(item.skill.name)} size={21}/></span><span>{item.skill.name}</span></span></td><td>{levels[item.proficiencyLevel]||item.proficiencyLevel}</td><td>{item.experienceYears} năm</td>{!allSkillsVerified&&<td><Tag className={styles.skillStatus} color={state.color}>{state.label}</Tag></td>}</tr>
      })}</tbody></table></div>{allSkillsVerified&&<p className={styles.skillNotice}><CheckCircleOutlined/> Các kỹ năng đã được duyệt cùng hồ sơ.</p>}</>:<p className={styles.muted}>Chưa cập nhật kỹ năng.</p>}
    </section>
    <section className={styles.card} aria-labelledby="technician-schedule-title">
      <h2 id="technician-schedule-title"><CalendarOutlined/> Lịch làm việc</h2>
      <div className={styles.week} aria-label="Các ngày đã đăng ký lịch làm việc">{weekly.map((item,index)=><div key={item.day} className={item.intervals.length?styles.scheduled:undefined} aria-label={days[item.day]+': '+(item.intervals.length?item.intervals.map(period=>period.start+' – '+period.end).join(', '):'Chưa đăng ký lịch')} title={days[item.day]+': '+(item.intervals.length?item.intervals.map(period=>period.start+' – '+period.end).join(', '):'Chưa đăng ký lịch')}><span>{dayLabels[index]}</span><span aria-hidden="true">{item.intervals.length?<CheckOutlined/>:'–'}</span></div>)}</div>
      {scheduleGroups.length?<div className={styles.schedule}>{scheduleGroups.map(group=><div key={group.indices[0]}><span><ClockCircleOutlined className={styles.clock}/>{group.indices.length===7?'Hằng ngày':group.indices.length===1?days[week[group.indices[0]]]:days[week[group.indices[0]]]+' – '+days[week[group.indices[group.indices.length-1]]]}</span><strong>{group.hours}</strong></div>)}</div>:<p className={styles.muted}>Kỹ thuật viên chưa thiết lập lịch làm việc.</p>}
    </section>
  </AdminLayout>
}
