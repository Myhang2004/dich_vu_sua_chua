import {AppstoreOutlined,FileSearchOutlined,LogoutOutlined,SafetyCertificateOutlined,SettingOutlined,TeamOutlined,ToolOutlined,UnorderedListOutlined,UserOutlined} from '@ant-design/icons'
import {Avatar} from 'antd'
import {useEffect,useState,type ReactNode} from 'react'
import {Link,useNavigate} from 'react-router-dom'
import {getAdminAiSettings} from '../features/admin/incident-ai-admin.api'
import {useAuth} from '../features/auth/useAuth'
import {AssignmentPolicyModal} from './AssignmentAdminPanel'
import {DispatchNotifications} from './DispatchNotifications'
import styles from './AdminLayout.module.scss'

export function AdminLayout({active,children}:{active:'overview'|'requests'|'users'|'technicians'|'catalog'|'ai'|'finance';children:ReactNode}){
  const {user,signOut}=useAuth();const navigate=useNavigate()
  const [settingsOpen,setSettingsOpen]=useState(false),[aiAvailable,setAiAvailable]=useState(false)
  useEffect(()=>{const controller=new AbortController();void getAdminAiSettings(controller.signal).then(()=>{if(!controller.signal.aborted)setAiAvailable(true)}).catch(()=>{});return()=>controller.abort()},[])
  const logout=async()=>{await signOut();navigate('/login',{replace:true})}
  const modules=[{icon:<AppstoreOutlined/>,title:'Tổng quan',path:'/admin',key:'overview'},{icon:<FileSearchOutlined/>,title:'Yêu cầu',path:'/admin/requests',key:'requests'},{icon:<TeamOutlined/>,title:'Người dùng',path:'/admin/users',key:'users'},{icon:<ToolOutlined/>,title:'Kỹ thuật viên',path:'/admin/technicians',key:'technicians'},{icon:<UnorderedListOutlined/>,title:'Dịch vụ',path:'/admin/catalog',key:'catalog'},{icon:<UnorderedListOutlined/>,title:'Thống kê tài chính',path:'/admin/finance',key:'finance'},...(aiAvailable||active==='ai'?[{icon:<SettingOutlined/>,title:'Quản lý AI',path:'/admin/ai',key:'ai'}]:[])]
  return <div className={styles.page}>
    <header className={styles.header}><div className={styles.headerInner}>
      <Link to="/admin" className={styles.brand}><span><SafetyCertificateOutlined/></span>FixLink Admin</Link>
      <div className={styles.account}><DispatchNotifications bell/><Avatar className={styles.avatar} icon={!user?.fullName?<UserOutlined/>:undefined} aria-label={user?.fullName??'Quản trị viên'}>{user?.fullName?.trim().charAt(0).toUpperCase()}</Avatar><div className={styles.accountName}><b>{user?.fullName}</b><small>Quản trị viên</small></div></div>
    </div></header>
    <div className={styles.layout}>
      <aside className={styles.sidebar}><span className={styles.navLabel}>QUẢN TRỊ</span>
        <nav aria-label="Điều hướng quản trị">{modules.map(item=><Link key={item.path} to={item.path} aria-current={item.key===active?'page':undefined} className={item.key===active?styles.activeNav:undefined}>{item.icon}<span>{item.title}</span></Link>)}<button onClick={()=>setSettingsOpen(true)}><SettingOutlined/><span>Cấu hình phân công</span></button></nav>
        <button className={styles.logout} onClick={logout}><LogoutOutlined/><span>Đăng xuất</span></button>
      </aside>
      <main className={styles.main}>{children}</main>
    </div>
    <AssignmentPolicyModal open={settingsOpen} onClose={()=>setSettingsOpen(false)}/>
  </div>
}
