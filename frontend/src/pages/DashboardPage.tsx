import {CustomerAvatar,CustomerAvatarUpload} from '../components/CustomerAvatar'
import type {ApiSuccess} from '../types/api'
import {http} from '../api/http'
import {ArrowRightOutlined,CalendarOutlined,CheckCircleOutlined,ClockCircleOutlined,CreditCardOutlined,DownOutlined,EnvironmentOutlined,FileSearchOutlined,FileTextOutlined,LogoutOutlined,PlusOutlined,SafetyCertificateOutlined,UserOutlined,ToolOutlined} from '@ant-design/icons'
import {Alert,App,Button,Dropdown,Modal,Spin,Tag} from 'antd'
import {useEffect,useMemo,useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {apiErrorMessage} from '../api/http'
import {DispatchNotifications} from '../components/DispatchNotifications'
import {HomeApplianceIcon,ServiceAppliancesArtwork} from '../components/HomeApplianceIcon'
import {assignmentMeta} from '../features/assignment/assignment.api'
import {useAuth} from '../features/auth/useAuth'
import {listBookings,type Booking} from '../features/booking/booking.api'
import {inspectionDemoMeta} from '../features/quotation/inspection-transfer-demo'
import {applianceKind,customerTask,dashboardActionLabel,hasDashboardDestination,isUpcomingBooking,matchesRequestFilter,requestHeading,type RequestFilter} from '../features/service-request/dashboard-presentation'
import {listServiceRequests,type ServiceRequest} from '../features/service-request/service-request.api'
import styles from './DashboardPage.module.scss'

const repairSteps=[
  {title:'Tạo yêu cầu',description:'Mô tả thiết bị và sự cố'},
  {title:'Ghép kỹ thuật viên',description:'Dựa trên kỹ năng và khoảng cách'},
  {title:'Xác nhận lịch',description:'Chọn thời gian phù hợp'},
  {title:'Duyệt báo giá',description:'Minh bạch trước khi sửa'},
  {title:'Hoàn thành',description:'Thanh toán và đánh giá'},
]
const statusMeta:Record<string,{label:string;color:string}>={REPAIR_DECLINED:{label:'Chờ thanh toán phí kiểm tra',color:'orange'},CLOSED:{label:'Đã kết thúc · Không sửa chữa',color:'default'},PENDING:{label:'Chờ xử lý',color:'default'},MATCHING:{label:'Đang tìm KTV',color:'processing'},AWAITING_BOOKING_CONFIRMATION:{label:'Chờ KTV xác nhận',color:'gold'},ASSIGNED:{label:'Đã phân công',color:'green'},TRAVELING:{label:'KTV đang di chuyển',color:'cyan'},INSPECTING:{label:'Đang kiểm tra',color:'blue'},AWAITING_QUOTE_APPROVAL:{label:'Chờ duyệt báo giá',color:'orange'},QUOTE_APPROVED:{label:'Đã duyệt báo giá',color:'lime'},REPAIRING:{label:'Đang sửa chữa',color:'processing'},AWAITING_CUSTOMER_CONFIRMATION:{label:'Chờ xác nhận hoàn thành',color:'purple'},COMPLETED:{label:'Hoàn thành',color:'green'},CANCELLED:{label:'Đã hủy',color:'red'},NO_TECHNICIAN_FOUND:{label:'Chưa tìm thấy KTV',color:'volcano'}}
const filters:Array<{key:RequestFilter;label:string}>=[{key:'all',label:'Tất cả'},{key:'attention',label:'Cần xử lý'},{key:'active',label:'Đang xử lý'},{key:'completed',label:'Đã kết thúc'},{key:'cancelled',label:'Đã hủy'}]
const formatDate=(value:string)=>new Date(value).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',year:'numeric'})
function Sparkles(){return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m10 3 2 7 7 2-7 2-2 7-2-7-7-2 7-2 2-7Zm9-2 1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3Z"/></svg>}

export function DashboardPage(){
  const {user,signOut}=useAuth()
  const [avatarUrl,setAvatarUrl]=useState<string|null>(null)
  const [editingAvatar,setEditingAvatar]=useState(false)
  useEffect(()=>{let active=true;void http.get<ApiSuccess<{avatarUrl:string|null}>>('/customer-portraits/me').then(({data})=>{if(active)setAvatarUrl(data.data.avatarUrl)}).catch(()=>{});return()=>{active=false}},[])
  const navigate=useNavigate()
  const {message}=App.useApp()
  const [requests,setRequests]=useState<ServiceRequest[]>([])
  const [bookings,setBookings]=useState<Booking[]>([])
  const [loading,setLoading]=useState(true)
  const [loadFailed,setLoadFailed]=useState(false)
  const [total,setTotal]=useState(0)
  const [filter,setFilter]=useState<RequestFilter>('all')
  const [visibleCount,setVisibleCount]=useState(5)
  const displayName=user?.fullName.split(' ').at(-1)??'bạn'
  const logout=async()=>{await signOut();navigate('/login',{replace:true})}
  useEffect(()=>{Promise.all([listServiceRequests(),listBookings()]).then(([requestData,bookingData])=>{setRequests(requestData.items);setBookings(bookingData.items);setTotal(requestData.pagination?.total??requestData.items.length)}).catch(error=>{setLoadFailed(true);void message.error(apiErrorMessage(error))}).finally(()=>setLoading(false))},[message])
  const activeRequests=useMemo(()=>requests.filter(item=>!['COMPLETED','CANCELLED','CLOSED'].includes(item.status)),[requests])
  const completedRequests=useMemo(()=>requests.filter(item=>item.status==='COMPLETED'),[requests])
  const bookingByRequest=useMemo(()=>{const map=new Map<string,Booking>();for(const item of bookings)if(item.serviceRequest?.id&&!map.has(item.serviceRequest.id))map.set(item.serviceRequest.id,item);return map},[bookings])
  const upcoming=useMemo(()=>bookings.filter(item=>isUpcomingBooking(item)&&bookingByRequest.get(item.serviceRequest.id)?.id===item.id).sort((a,b)=>new Date(a.scheduledStartAt).getTime()-new Date(b.scheduledStartAt).getTime()),[bookings,bookingByRequest])
  const tasks=useMemo(()=>requests.flatMap(request=>{const task=customerTask(request,bookingByRequest.get(request.id));return task?[{request,task}]:[]}),[requests,bookingByRequest])
  const taskByRequest=useMemo(()=>new Map(tasks.map(item=>[item.request.id,item.task])),[tasks])
  const filtered=useMemo(()=>requests.filter(request=>matchesRequestFilter(request,filter,taskByRequest.get(request.id))).map((request,index)=>({request,index})).sort((a,b)=>Number(taskByRequest.has(b.request.id))-Number(taskByRequest.has(a.request.id))||a.index-b.index).map(item=>item.request),[requests,filter,taskByRequest])
  const visible=filtered.slice(0,visibleCount)
  // Preserve the existing request destination precedence and lifecycle routing.
  const openRequest=(request:ServiceRequest)=>{const booking=bookingByRequest.get(request.id);if(['OPEN_FOR_CLAIM','AUTO_ASSIGNING','NEEDS_ADMIN'].includes(request.assignmentStatus??''))return navigate(`/requests/${request.id}/submitted`);const canReschedule=['PENDING','NO_TECHNICIAN_FOUND','AWAITING_BOOKING_CONFIRMATION'].includes(request.status);const schedulePassed=canReschedule&&new Date(request.preferredStartAt)<=new Date();if(booking?.status==='ACCEPTED')return navigate(`/bookings/${booking.id}`);if(schedulePassed)return navigate(`/requests/${request.id}/matches`);if(request.status==='NO_TECHNICIAN_FOUND'||(request.status==='PENDING'&&['REJECTED','EXPIRED'].includes(booking?.status??'')))return navigate(`/requests/${request.id}/matches`);if(request.status==='PENDING')return navigate(`/requests/${request.id}/submitted`);if(request.status==='AWAITING_BOOKING_CONFIRMATION')return booking?.status==='PENDING'?navigate(`/bookings/${booking.id}`):navigate(`/requests/${request.id}/matches`);if(booking)return navigate(`/bookings/${booking.id}`);if(request.status==='MATCHING')return navigate(`/requests/${request.id}/matches`)}
  const chooseFilter=(next:RequestFilter)=>{setFilter(next);setVisibleCount(5)}
  const showTasks=()=>{chooseFilter('attention');document.getElementById('requests')?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'})}

  return <div className={styles.page}>
    <Modal title="Ảnh đại diện của bạn" open={editingAvatar} onCancel={()=>setEditingAvatar(false)} footer={null}>
      <div style={{display:'flex',alignItems:'center',gap:20,margin:'24px 0'}}><CustomerAvatar avatarUrl={avatarUrl} name={user?.fullName??''} size={80}/><CustomerAvatarUpload onSaved={setAvatarUrl}/></div>
      <p>JPG, PNG hoặc WebP · Tối đa 5 MB.</p>
    </Modal>
    <header className={styles.header}><div className={styles.headerInner}>
      <a className={styles.brand} href="/app" aria-label="FixLink - Trang tổng quan"><span><ToolOutlined/></span><b>FixLink</b></a>
      <nav aria-label="Điều hướng chính"><a className={styles.active} href="/app" aria-current="page">Tổng quan</a><a href="#requests">Yêu cầu của bạn</a></nav>
      <DispatchNotifications bell/>
      <Dropdown trigger={['click']} menu={{items:[{key:'portrait',label:'Thay ảnh đại diện',icon:<UserOutlined/>,onClick:()=>setEditingAvatar(true)},{key:'logout',label:'Đăng xuất',icon:<LogoutOutlined/>,onClick:logout}]}}><button className={styles.user} type="button" aria-label="Tài khoản của bạn"><CustomerAvatar avatarUrl={avatarUrl} name={user?.fullName??''} size={40}/><span><strong>{user?.fullName}</strong><small>Khách hàng</small></span><DownOutlined className={styles.chevron}/></button></Dropdown>
    </div></header>
    <main>
      <section className={styles.hero}>
        <div className={styles.heroCopy}><span className={styles.eyebrow}>DỊCH VỤ SỬA CHỮA TẠI NHÀ</span><h1>Xin chào, {displayName}!</h1><p>Thiết bị gặp sự cố?<br/>Đặt lịch dễ dàng, an tâm cùng FixLink.</p><div className={styles.heroActions}><Button className={styles.primaryAction} type="primary" size="large" icon={<PlusOutlined/>} onClick={()=>navigate('/requests/new')}>Tạo yêu cầu sửa chữa</Button><span><SafetyCertificateOutlined/> Báo giá rõ ràng trước khi sửa</span></div></div>
        <div className={styles.heroArtwork}><ServiceAppliancesArtwork/><span><CheckCircleOutlined/> Chăm sóc thiết bị, kết nối an tâm</span></div>
      </section>

      <section className={styles.stats} aria-label="Thống kê dịch vụ">
        <article className={styles.statAmber}><span className={styles.statIcon}><ClockCircleOutlined/></span><div><strong>{loading||loadFailed?'—':activeRequests.length}</strong><h2>Đang xử lý</h2><p>Yêu cầu sửa chữa</p></div></article>
        <article className={styles.statBlue}><span className={styles.statIcon}><CalendarOutlined/></span><div><strong>{loading||loadFailed?'—':upcoming.length}</strong><h2>Lịch sắp tới</h2><p>Lịch hẹn đã xác nhận</p></div></article>
        <article className={styles.statGreen}><span className={styles.statIcon}><CheckCircleOutlined/></span><div><strong>{loading||loadFailed?'—':completedRequests.length}</strong><h2>Đã hoàn thành</h2><p>Dịch vụ sửa chữa</p></div></article>
      </section>

      <section className={styles.aiCard} aria-label="Giới thiệu Trợ lý AI FixLink"><span className={styles.aiIcon}><Sparkles/></span><div><h2>Chưa rõ thiết bị gặp sự cố gì?</h2><p>Trợ lý AI FixLink hỗ trợ gợi ý sự cố qua ảnh và mô tả khi bạn tạo yêu cầu.</p></div><Button type="text" onClick={()=>navigate('/requests/new')}>Khám phá trợ lý AI <ArrowRightOutlined/></Button></section>

      <section className={styles.contentGrid}>
        <section className={styles.recentCard} id="requests" aria-labelledby="requests-title">
          <div className={styles.sectionHeading}><span className={styles.sectionIcon}><FileTextOutlined/></span><div><span className={styles.eyebrow}>THEO DÕI DỊCH VỤ</span><h2 id="requests-title">Yêu cầu của bạn</h2><p>Các yêu cầu cần bạn phản hồi được ưu tiên hiển thị.</p></div></div>
          <div className={styles.filters} role="group" aria-label="Lọc yêu cầu theo trạng thái">{filters.map(item=><button type="button" key={item.key} aria-pressed={filter===item.key} className={filter===item.key?styles.filterActive:undefined} onClick={()=>chooseFilter(item.key)}>{item.label}{item.key==='attention'&&tasks.length>0&&<span>{tasks.length}</span>}</button>)}</div>
          {loading?<div className={styles.loading}><Spin/><p>Đang tải yêu cầu của bạn…</p></div>:loadFailed?<div className={styles.loadError}><Alert type="warning" showIcon message="Chưa tải được yêu cầu" description="Dữ liệu tạm thời chưa khả dụng. Vui lòng tải lại trang để kiểm tra."/></div>:!filtered.length?<div className={styles.emptyState}><span><FileSearchOutlined/></span><h3>{requests.length?'Chưa có yêu cầu trong nhóm này':'Bạn chưa có yêu cầu sửa chữa'}</h3><p>{requests.length?'Thử chọn bộ lọc khác để xem yêu cầu của bạn.':'Tạo yêu cầu đầu tiên để tìm kỹ thuật viên phù hợp.'}</p>{requests.length?<Button type="text" onClick={()=>chooseFilter('all')}>Xem tất cả yêu cầu</Button>:<Button type="primary" icon={<PlusOutlined/>} onClick={()=>navigate('/requests/new')}>Tạo yêu cầu</Button>}</div>:<>
            <div className={styles.requestList}>{visible.map(request=>{
              const booking=bookingByRequest.get(request.id),task=taskByRequest.get(request.id)
              const hasConfirmedBooking=booking?.status==='ACCEPTED'
              const canReschedule=['PENDING','NO_TECHNICIAN_FOUND','AWAITING_BOOKING_CONFIRMATION'].includes(request.status)&&!hasConfirmedBooking
              const schedulePassed=canReschedule&&new Date(request.preferredStartAt)<=new Date()
              const rejected=request.assignmentStatus!=='OPEN_FOR_CLAIM'&&!schedulePassed&&request.status==='PENDING'&&booking?.status==='REJECTED'
              const expired=request.assignmentStatus!=='OPEN_FOR_CLAIM'&&!schedulePassed&&request.status==='PENDING'&&booking?.status==='EXPIRED'
              const awaitingSelection=!schedulePassed&&request.status==='AWAITING_BOOKING_CONFIRMATION'&&booking?.status!=='PENDING'&&!hasConfirmedBooking
              const demoMeta=inspectionDemoMeta(request)
              const meta=demoMeta??assignmentMeta(request)??(schedulePassed?{label:'Đã quá thời gian',color:'default'}:rejected?{label:'KTV đã từ chối',color:'error'}:expired?{label:'KTV không phản hồi',color:'warning'}:awaitingSelection?{label:'Chờ bạn chọn KTV',color:'cyan'}:(statusMeta[request.status]??{label:request.status,color:'default'}))
              const displayStatus=request.assignmentStatus==='OPEN_FOR_CLAIM'&&request.serviceStatus==='WAITING_SERVICE'||request.status==='MATCHING'?'Đang tìm kỹ thuật viên':meta.label
              const actionLabel=dashboardActionLabel(request,task)
              const heading=requestHeading(request.title)
              const scheduledStart=hasConfirmedBooking&&booking.scheduledStartAt?booking.scheduledStartAt:request.preferredStartAt
              return <article key={request.id} className={`${styles.requestCard} ${task?styles.needsAction:''}`} aria-label={request.title}>
                <div className={styles.requestHeader}><span className={styles.deviceIcon}><HomeApplianceIcon kind={applianceKind(heading.device)}/></span><div className={styles.requestTitle}><h3>{heading.device}</h3>{heading.problem&&<p>{heading.problem}</p>}</div><Tag color={meta.color}>{displayStatus}</Tag></div>
                <div className={styles.requestInfo}><span><EnvironmentOutlined/>{[request.addressLine,request.ward,request.district,request.city].filter(Boolean).join(', ')}</span>{['PENDING','ACCEPTED'].includes(booking?.status??'')&&<span><UserOutlined/>{booking?.technician.user.fullName}</span>}</div>
                {task?<div className={styles.actionNote}><ClockCircleOutlined/><span>{task.description}</span></div>:hasConfirmedBooking&&<div className={styles.confirmed}><CheckCircleOutlined/>{demoMeta?demoMeta.label:assignmentMeta(request)?.label??(request.status==='CLOSED'?'Đã kết thúc — không sửa chữa':request.status==='REPAIR_DECLINED'?'Chờ thanh toán phí kiểm tra':request.status==='COMPLETED'?'Dịch vụ đã hoàn thành — Cảm ơn bạn đã sử dụng FixLink.':'Kỹ thuật viên đã xác nhận lịch')}</div>}
                {rejected&&booking.rejectionReason&&<p className={styles.rejection}>Lý do KTV từ chối: {booking.rejectionReason}</p>}
                <footer className={styles.requestFooter}><div><span><CalendarOutlined/>{formatDate(scheduledStart)}</span><small>{request.code}</small></div><Button type={task?'primary':'text'} disabled={!hasDashboardDestination(request,booking)} title={!hasDashboardDestination(request,booking)?'Yêu cầu chưa có lịch chi tiết để mở.':`Mở chi tiết để ${actionLabel.toLocaleLowerCase('vi-VN')}`} onClick={()=>openRequest(request)} aria-label={`${actionLabel}: ${request.title}`}>{actionLabel} <ArrowRightOutlined/></Button></footer>
              </article>
            })}</div>
            <div className={styles.listFooter}><span>Hiển thị {visible.length}/{filtered.length} yêu cầu</span><div>{visibleCount>5&&<Button type="text" onClick={()=>setVisibleCount(5)}>Thu gọn</Button>}{visible.length<filtered.length&&<Button type="text" onClick={()=>setVisibleCount(value=>value+5)}>Xem thêm ({Math.min(5,filtered.length-visible.length)}) <DownOutlined/></Button>}</div></div>
          </>}
          {!loading&&total>requests.length&&<p className={styles.loadedHint}>Đang xem {requests.length} yêu cầu gần nhất trong tổng số {total}. Bộ lọc áp dụng cho danh sách đã tải.</p>}
        </section>

        <aside className={styles.sidebar}>
          <section className={styles.sideCard}><div className={styles.sideHeading}><span><ClockCircleOutlined/></span><div className={styles.sideHeadingCopy}><h2>Việc cần thực hiện</h2><p>Các yêu cầu đang chờ bạn phản hồi</p></div>{!loading&&tasks.length>0&&<b>{tasks.length}</b>}</div>
            {loading?<p className={styles.sideEmpty}>Đang tải thông tin…</p>:loadFailed?<p className={styles.sideEmpty}>Chưa tải được thông tin.</p>:tasks.length?<><div className={styles.taskList}>{tasks.slice(0,3).map(({request,task})=><button key={request.id} type="button" onClick={()=>openRequest(request)}><span className={styles.taskIcon}>{task.kind==='payment'?<CreditCardOutlined/>:task.kind==='quote'?<FileTextOutlined/>:task.kind==='completion'?<CheckCircleOutlined/>:<CalendarOutlined/>}</span><span><strong>{task.label}</strong><small>{requestHeading(request.title).device}</small></span><ArrowRightOutlined/></button>)}</div>{tasks.length>3&&<Button type="text" block onClick={showTasks}>Xem {tasks.length} việc cần xử lý <ArrowRightOutlined/></Button>}</>:<div className={styles.allCaughtUp}><CheckCircleOutlined/><div><strong>Không có việc đang chờ</strong><p>Bạn có thể theo dõi tiến độ trong danh sách yêu cầu.</p></div></div>}
          </section>
          <section className={styles.sideCard}><div className={styles.sideHeading}><span><CalendarOutlined/></span><div className={styles.sideHeadingCopy}><h2>Lịch hẹn sắp tới</h2><p>Theo dõi lịch sửa chữa đã xác nhận</p></div></div>
            {loading?<p className={styles.sideEmpty}>Đang tải lịch hẹn…</p>:loadFailed?<p className={styles.sideEmpty}>Chưa tải được lịch hẹn.</p>:upcoming.length?<div className={styles.appointmentList}>{upcoming.slice(0,3).map(booking=>{const date=new Date(booking.scheduledStartAt);return <button type="button" key={booking.id} onClick={()=>navigate(`/bookings/${booking.id}`)}><span className={styles.dateTile}><strong>{date.getDate()}</strong><small>TH {date.getMonth()+1}</small></span><span><strong>{requestHeading(booking.serviceRequest.title).device}</strong><small>{date.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})} · {date.toLocaleDateString('vi-VN')}</small><small>{booking.technician.user.fullName}</small></span><ArrowRightOutlined/></button>})}</div>:<p className={styles.sideEmpty}>Chưa có lịch hẹn sắp tới đã xác nhận.</p>}
          </section>
          <details className={styles.processCard}><summary><span><SafetyCertificateOutlined/> Quy trình dịch vụ</span><DownOutlined/></summary><ol className={styles.processList}>{repairSteps.map((step,index)=><li key={step.title}><span>{index+1}</span><div><strong>{step.title}</strong><small>{step.description}</small></div></li>)}</ol></details>
          <p className={styles.securityNote}><SafetyCertificateOutlined/> Thông tin và tài khoản của bạn được bảo vệ.</p>
        </aside>
      </section>
    </main>
  </div>
}
