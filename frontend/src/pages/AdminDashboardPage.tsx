import {assignmentMeta} from '../features/assignment/assignment.api'
import {AssignmentAdminPanel} from '../components/AssignmentAdminPanel'
import {InspectionBankQueue} from '../components/InspectionBankTransfer'
import {AdminLayout} from '../components/AdminLayout'
import {HomeApplianceIcon} from '../components/HomeApplianceIcon'
import {applianceKind,requestHeading} from '../features/service-request/dashboard-presentation'
import { inspectionDemoMeta } from '../features/quotation/inspection-transfer-demo'
import { CheckCircleOutlined, ClockCircleOutlined, ExclamationCircleOutlined, RightOutlined, TeamOutlined, ToolOutlined, UnorderedListOutlined, UserOutlined } from '@ant-design/icons'
import { Alert, App, Spin } from 'antd'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { getAdminDashboard, type AdminDashboardData } from '../features/admin/admin.api'
import styles from './AdminDashboardPage.module.scss'

const statusLabels:Record<string,{label:string;color:string}>={PENDING:{label:'Chờ xử lý',color:'default'},MATCHING:{label:'Đang ghép KTV',color:'processing'},AWAITING_BOOKING_CONFIRMATION:{label:'Chờ KTV xác nhận',color:'gold'},ASSIGNED:{label:'Đã phân công',color:'cyan'},TRAVELING:{label:'KTV đang di chuyển',color:'blue'},INSPECTING:{label:'Đang kiểm tra',color:'geekblue'},AWAITING_QUOTE_APPROVAL:{label:'Chờ duyệt báo giá',color:'orange'},QUOTE_APPROVED:{label:'Đã duyệt báo giá',color:'lime'},REPAIRING:{label:'Đang sửa chữa',color:'processing'},AWAITING_CUSTOMER_CONFIRMATION:{label:'Chờ xác nhận hoàn thành',color:'purple'},COMPLETED:{label:'Hoàn thành',color:'success'},CANCELLED:{label:'Đã hủy',color:'error'},NO_TECHNICIAN_FOUND:{label:'Chưa tìm thấy KTV',color:'warning'}}

statusLabels.REPAIR_DECLINED={label:'Không sửa · Chờ thu phí kiểm tra',color:'orange'}
statusLabels.CLOSED={label:'Đã kết thúc · Không sửa chữa',color:'default'}

export function AdminDashboardPage(){
  const [supportCount,setSupportCount]=useState(0)
  const{message}=App.useApp();const[data,setData]=useState<AdminDashboardData>();const[loading,setLoading]=useState(true)
  useEffect(()=>{void getAdminDashboard().then(setData).catch((error)=>message.error(apiErrorMessage(error))).finally(()=>setLoading(false))},[message])
  const stats=data?.statistics
  const cards=[
    {icon:<TeamOutlined/>,label:'Khách hàng',value:stats?.customers??0,tone:'blue'},
    {icon:<ToolOutlined/>,label:'Kỹ thuật viên',value:stats?.technicians??0,tone:'green'},
    {icon:<ClockCircleOutlined/>,label:'Đang hoạt động',value:stats?.activeRequests??0,tone:'amber'},
    {icon:<CheckCircleOutlined/>,label:'Hoàn thành',value:stats?.completedRequests??0,tone:'green'},
    {icon:<UnorderedListOutlined/>,label:'Loại thiết bị',value:stats?.deviceTypes??0,tone:'blue'},
    {icon:<ExclamationCircleOutlined/>,label:'Cần hỗ trợ phân công',value:supportCount,tone:'amber'}
  ]
  return <AdminLayout active="overview">
        <div className={styles.intro}><h1>Tổng quan hệ thống</h1><p>Giám sát hoạt động dịch vụ FixLink</p></div>
        {loading?<div className={styles.loading}><Spin size="large"/></div>:!data?<Alert type="error" showIcon message="Không thể tải dữ liệu Dashboard"/>:<>
          <section className={styles.stats} aria-label="Thống kê hệ thống">{cards.map(item=><article key={item.label}><span className={styles[item.tone]}>{item.icon}</span><div><strong>{item.value}</strong><p>{item.label}</p></div></article>)}</section>
          <AssignmentAdminPanel compact onCountChange={setSupportCount} extraCount={stats?.pendingTechnicians??0} extraAttention={Boolean(stats?.pendingTechnicians)&&<div className={styles.approvalRow}><span><UserOutlined/></span><div><strong>Hồ sơ KTV chờ duyệt</strong><p>{stats?.pendingTechnicians} hồ sơ cần kiểm tra</p></div><Link to="/admin/technicians">Xử lý <RightOutlined/></Link></div>}/>
          <div className={styles.bankQueue}><InspectionBankQueue/></div>
          <section className={styles.recent} aria-labelledby="admin-recent-title">
            <div className={styles.sectionTitle}><h2 id="admin-recent-title">Yêu cầu gần đây</h2><Link to="/admin/requests">Xem tất cả <RightOutlined/></Link></div>
            {data.recentRequests.length===0?<div className={styles.empty}>Chưa có yêu cầu sửa chữa nào.</div>:<ul className={styles.requestList}>{data.recentRequests.map(request=>{const status=inspectionDemoMeta(request)??assignmentMeta(request)??statusLabels[request.status]??{label:request.status,color:'default'};return <li key={request.id}><Link className={styles.requestRow} to={'/admin/requests/'+request.id}>
              <span className={styles.deviceIcon}><HomeApplianceIcon kind={applianceKind(requestHeading(request.title).device)} size={21}/></span>
              <div className={styles.requestInfo}><strong>{request.title}</strong><time dateTime={request.createdAt}>{new Date(request.createdAt).toLocaleDateString('vi-VN')}</time></div>
              <span className={styles.requestStatus} data-color={status.color}>{status.label}</span><RightOutlined className={styles.requestArrow}/>
            </Link></li>})}</ul>}
          </section>
        </>}
  </AdminLayout>
}
