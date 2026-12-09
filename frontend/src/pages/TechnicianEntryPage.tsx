import { CheckCircleOutlined, ClockCircleOutlined, LogoutOutlined, SafetyCertificateOutlined, ToolOutlined } from '@ant-design/icons'
import { App, Button, Spin, Tag } from 'antd'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { useAuth } from '../features/auth/useAuth'
import { getMyTechnicianProfile, type TechnicianProfile } from '../features/technician/technician.api'
import { TechnicianDashboardPage } from './TechnicianDashboardPage'
import styles from './TechnicianEntryPage.module.scss'
import { TechnicianVettingPanel } from '../components/TechnicianVettingPanel'
import { useVettingEnabled } from '../features/technician/useVettingEnabled'

export function TechnicianEntryPage(){
 const vettingEnabled=useVettingEnabled()
 const{user,signOut}=useAuth();const{message}=App.useApp();const navigate=useNavigate();const[profile,setProfile]=useState<TechnicianProfile>();const[loading,setLoading]=useState(true)
 useEffect(()=>{getMyTechnicianProfile().then(setProfile).catch(error=>message.error(apiErrorMessage(error))).finally(()=>setLoading(false))},[message])
 if(loading||vettingEnabled===undefined)return <div className={styles.loading}><Spin size="large"/></div>
 if(profile?.approvalStatus==='APPROVED')return <TechnicianDashboardPage avatarUrl={profile.user?.avatarUrl}/>
 const rejected=profile?.approvalStatus==='REJECTED'
 const logout=async()=>{await signOut();navigate('/login',{replace:true})}
 if(vettingEnabled)return <div className={styles.page}><header><a href="/app"><b>FixLink</b></a><Button onClick={logout}>Đăng xuất</Button></header><main><TechnicianVettingPanel/></main></div>
 return <div className={styles.page}><header><a href="/app"><span><ToolOutlined/></span><b>FixLink</b></a><Button icon={<LogoutOutlined/>} onClick={logout}>Đăng xuất</Button></header><main><section className={styles.card}><div className={styles.icon}>{rejected?<SafetyCertificateOutlined/>:<CheckCircleOutlined/>}</div><Tag color={rejected?'error':'gold'} icon={!rejected?<ClockCircleOutlined/>:undefined}>{rejected?'HỒ SƠ CẦN CẬP NHẬT':'ĐANG CHỜ DUYỆT'}</Tag><h1>{rejected?'Hồ sơ chưa được phê duyệt':'Hồ sơ đã được gửi thành công'}</h1><p>{rejected?'Hồ sơ kỹ thuật viên của bạn chưa được quản trị viên phê duyệt. Vui lòng liên hệ bộ phận hỗ trợ để cập nhật hồ sơ.':'Hồ sơ kỹ thuật viên của bạn đang chờ quản trị viên xét duyệt.'}</p><div className={styles.notice}><ClockCircleOutlined/><div><b>{rejected?'Chưa được duyệt':'Đang chờ duyệt'}</b><span>Bạn có thể đăng nhập để theo dõi trạng thái hồ sơ. Chức năng nhận việc sẽ được mở sau khi hồ sơ được phê duyệt.</span></div></div><small>Tài khoản: {user?.email}</small></section></main></div>
}
