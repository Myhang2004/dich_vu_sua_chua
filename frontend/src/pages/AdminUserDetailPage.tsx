import {CustomerAvatar,CustomerAvatarUpload} from '../components/CustomerAvatar'
import {ArrowLeftOutlined,CheckCircleOutlined,ClockCircleOutlined,CloseCircleOutlined,EyeOutlined,FileTextOutlined,MailOutlined,PhoneOutlined,RightOutlined,StarOutlined} from '@ant-design/icons'
import {Alert,Button,Empty,Modal,Spin,Tag} from 'antd'
import {useEffect,useState} from 'react'
import {Link,useNavigate,useParams} from 'react-router-dom'
import {apiErrorMessage} from '../api/http'
import {AdminLayout} from '../components/AdminLayout'
import {HomeApplianceIcon} from '../components/HomeApplianceIcon'
import {applianceKind,requestHeading} from '../features/service-request/dashboard-presentation'
import {getAdminCustomer,type AdminCustomerDetail} from '../features/admin/admin.api'
import {requestStatusMeta} from './admin-request-meta'
import styles from './AdminUserDetailPage.module.scss'

const requestStatuses:Record<string,{label:string;color:string}>=requestStatusMeta
const date=(value:string)=>new Date(value).toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric'})
const time=(value:string)=>new Date(value).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit',second:'2-digit'})

export function AdminUserDetailPage(){
  const {id}=useParams();const navigate=useNavigate()
  const [data,setData]=useState<AdminCustomerDetail>(),[error,setError]=useState('')
  const [showAll,setShowAll]=useState(false),[reviewRequest,setReviewRequest]=useState<AdminCustomerDetail['serviceRequests'][number]>()
  useEffect(()=>{setShowAll(false);setReviewRequest(undefined);if(!id)return;void getAdminCustomer(id).then(setData).catch(reason=>setError(apiErrorMessage(reason)))},[id])
  if(error)return <AdminLayout active="users"><div className={styles.state}><Alert type="error" showIcon message={error}/><Button onClick={()=>navigate('/admin/users')}>Quay lại danh sách</Button></div></AdminLayout>
  if(!data||data.id!==id)return <AdminLayout active="users"><div className={styles.state}><Spin size="large"/></div></AdminLayout>
  const account=data.status==='ACTIVE'?{label:'Đang hoạt động',color:'success'}:data.status==='BLOCKED'?{label:'Tạm khóa',color:'error'}:{label:'Ngừng hoạt động',color:'default'}
  const requests=showAll?data.serviceRequests:data.serviceRequests.slice(0,5)
  const stats=[
    {icon:<FileTextOutlined/>,value:data.statistics.totalRequests,label:'Tổng yêu cầu',tone:'green'},
    {icon:<ClockCircleOutlined/>,value:data.statistics.activeRequests,label:'Đang hoạt động',tone:'blue'},
    {icon:<CheckCircleOutlined/>,value:data.statistics.completedRequests,label:'Hoàn thành',tone:'green'},
    {icon:<CloseCircleOutlined/>,value:data.statistics.cancelledRequests,label:'Đã hủy',tone:'red'},
    {icon:<StarOutlined/>,value:data.statistics.reviews,label:'Đánh giá',tone:'amber'}
  ]
  return <AdminLayout active="users">
    <div className={styles.intro}><button onClick={()=>navigate('/admin/users')}><ArrowLeftOutlined/> Người dùng <span>/ Chi tiết khách hàng</span></button><h1>Chi tiết khách hàng</h1></div>
    <section className={styles.profile} aria-label="Thông tin tài khoản khách hàng">
      <div className={styles.identity}><CustomerAvatar avatarUrl={data.avatarUrl} name={data.fullName} size={80}/><div className={styles.contact}><h2>{data.fullName}</h2><a href={'mailto:'+data.email} title={data.email}><MailOutlined/><span>{data.email}</span></a>{data.phone&&<a href={'tel:'+data.phone}><PhoneOutlined/><span>{data.phone}</span></a>}</div><Tag color={account.color}>{account.label}</Tag></div>
      <CustomerAvatarUpload owner={data.id} onSaved={avatarUrl=>setData(current=>current?{...current,avatarUrl}:current)}/><p>JPG, PNG hoặc WebP · Tối đa 5 MB.</p>
      <dl className={styles.accountInfo}><div><dt>Ngày tham gia</dt><dd>{date(data.createdAt)}</dd></div><div><dt>Đăng nhập gần nhất</dt><dd>{data.lastLoginAt?<><span>{date(data.lastLoginAt)}</span><small>{time(data.lastLoginAt)}</small></>:'Chưa đăng nhập'}</dd></div><div><dt>Xác thực email</dt><dd className={data.emailVerifiedAt?styles.verified:styles.unverified} title={data.emailVerifiedAt?date(data.emailVerifiedAt)+' '+time(data.emailVerifiedAt):undefined}>{data.emailVerifiedAt?'Đã xác nhận':'Chưa xác nhận'}</dd></div></dl>
    </section>
    <section className={styles.stats} aria-label="Thống kê hoạt động khách hàng">{stats.map(item=><article key={item.label}><span className={styles[item.tone]}>{item.icon}</span><strong>{item.value}</strong><p>{item.label}</p></article>)}</section>
    <section className={styles.history} aria-labelledby="customer-request-history">
      <div className={styles.sectionTitle}><div><h2 id="customer-request-history">Lịch sử yêu cầu</h2><p>{requests.length} yêu cầu gần nhất</p></div>{data.serviceRequests.length>5&&<Button type="text" onClick={()=>setShowAll(value=>!value)}>{showAll?'Thu gọn':data.statistics.totalRequests>data.serviceRequests.length?'Xem thêm ('+data.serviceRequests.length+')':'Xem tất cả ('+data.serviceRequests.length+')'} <RightOutlined/></Button>}</div>
      {requests.length===0?<div className={styles.empty}><Empty description="Khách hàng chưa tạo yêu cầu sửa chữa"/></div>:<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">Yêu cầu</th><th scope="col">Kỹ thuật viên</th><th scope="col">Trạng thái</th><th scope="col">Đánh giá</th><th scope="col"><span className={styles.srOnly}>Chi tiết</span></th></tr></thead><tbody>{requests.map(request=>{const status=requestStatuses[request.status]??{label:request.status,color:'default'};return <tr key={request.id}>
        <td><Link className={styles.requestIdentity} to={'/admin/requests/'+request.id} title={request.code}><span className={styles.deviceIcon}><HomeApplianceIcon kind={applianceKind(request.deviceType.name)} size={20}/></span><span><strong>{request.deviceType.name}</strong><small>{requestHeading(request.title).problem||request.title}</small>{request.priority==='URGENT'&&<Tag color="red" className={styles.urgent}>Cần sửa gấp</Tag>}</span></Link></td>
        <td><span>{request.assignedTechnician?.fullName??'Chưa phân công'}</span><time dateTime={request.createdAt} title={time(request.createdAt)}>{date(request.createdAt)}</time></td>
        <td><Tag className={styles.status} color={status.color}>{status.label}</Tag></td>
        <td>{request.review?<Button className={styles.reviewButton} type="text" icon={<StarOutlined/>} onClick={()=>setReviewRequest(request)} aria-label={'Xem đánh giá '+request.review.rating+' cho '+request.title}>{request.review.rating}/5</Button>:<span className={styles.muted}>—</span>}</td>
        <td><Link className={styles.detailLink} to={'/admin/requests/'+request.id} title="Xem chi tiết yêu cầu" aria-label={'Xem chi tiết '+request.title}><EyeOutlined/></Link></td>
      </tr>})}</tbody></table></div>}
      <footer className={styles.footer}>Hiển thị {requests.length} trong tổng số {data.statistics.totalRequests} yêu cầu{data.statistics.totalRequests>data.serviceRequests.length?' · Chỉ tải tối đa 20 yêu cầu gần nhất':''}</footer>
    </section>
    <Modal open={Boolean(reviewRequest)} title="Đánh giá dịch vụ" onCancel={()=>setReviewRequest(undefined)} footer={<Button onClick={()=>setReviewRequest(undefined)}>Đóng</Button>}><p>{reviewRequest?.title}</p><p className={styles.reviewScore}><StarOutlined/> {reviewRequest?.review?.rating}/5</p><p className={styles.reviewComment}>{reviewRequest?.review?.comment||'Khách hàng không để lại nhận xét.'}</p></Modal>
  </AdminLayout>
}
