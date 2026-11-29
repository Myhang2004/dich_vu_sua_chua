import {DispatchCustomerPanel,type DispatchCustomerView} from '../components/DispatchCustomerPanel'
import { ArrowLeftOutlined, ArrowRightOutlined, CalendarOutlined, CheckCircleOutlined, ClockCircleOutlined, ReloadOutlined, TeamOutlined, ToolOutlined } from '@ant-design/icons'
import { Button, Input, Modal, Spin, Tag, message } from 'antd'
import {HomeApplianceIcon} from '../components/HomeApplianceIcon'
import {applianceKind,requestHeading} from '../features/service-request/dashboard-presentation'
import {assignmentLabels} from '../features/assignment/assignment.api'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { runMatching } from '../features/matching/matching.api'
import { cancelServiceRequest, getServiceRequest, type ServiceRequest } from '../features/service-request/service-request.api'
import styles from './SubmittedRequestPage.module.scss'

export function SubmittedRequestPage() {
  const { id } = useParams(); const navigate = useNavigate(); const [request,setRequest] = useState<ServiceRequest>(); const [loading,setLoading] = useState(true); const [matching,setMatching] = useState(false);const[cancelOpen,setCancelOpen]=useState(false);const[reason,setReason]=useState('')
  useEffect(() => { if (!id) return; getServiceRequest(id).then(setRequest).catch(error => message.error(apiErrorMessage(error))).finally(() => setLoading(false)) }, [id])
  const findTechnicians = async () => { if (!id) return; try { setMatching(true); await runMatching(id); navigate(`/requests/${id}/matches`) } catch(error) { message.error(apiErrorMessage(error)) } finally { setMatching(false) } }
  const cancel=async()=>{if(!id||reason.trim().length<5){message.warning('Vui lòng nhập lý do hủy ít nhất 5 ký tự');return}try{setMatching(true);await cancelServiceRequest(id,reason.trim());message.success('Đã hủy yêu cầu');navigate('/app',{replace:true})}catch(error){message.error(apiErrorMessage(error))}finally{setMatching(false)}}
  const renderDispatch=({request:current,refresh,changeSchedule,viewBooking}:DispatchCustomerView)=>{
    const heading=requestHeading(current.title),assigned=current.assignmentStatus==='ASSIGNED';
    const canFind=!current.assignmentStatus||['SELECTING_PREFERRED','NEEDS_ADMIN'].includes(current.assignmentStatus);
    const date=new Date(current.preferredStartAt);
    const time=date.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
    const endDate=current.preferredEndAt?new Date(current.preferredEndAt):undefined;
    const validEnd=endDate&&!Number.isNaN(endDate.getTime());
    const timeRange=validEnd?`${time}–${endDate.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})}${endDate.toLocaleDateString('vi-VN')!==date.toLocaleDateString('vi-VN')?` (${endDate.toLocaleDateString('vi-VN')})`:''}`:time;
    return <>
      <section className={styles.requestCard} aria-labelledby="submitted-request-info"><div className={styles.cardHeading}><h2 id="submitted-request-info">Thông tin yêu cầu</h2><Tag color={assigned?'green':current.assignmentStatus==='NEEDS_ADMIN'?'volcano':'orange'}>{current.assignmentStatus==='SELECTING_PREFERRED'?'Chờ chọn kỹ thuật viên':assignmentLabels[current.assignmentStatus??'']??'Chờ xử lý'}</Tag></div><div className={styles.deviceRow}><span className={styles.deviceIcon}><HomeApplianceIcon kind={applianceKind(heading.device)} size={26}/></span><div><h3>{current.title}</h3><p>Mức độ {current.priority==='URGENT'?'cần sửa gấp':'thông thường'}</p></div></div><div className={styles.scheduleRow}><span><CalendarOutlined/> {timeRange} · {date.toLocaleDateString('vi-VN')}</span>{current.serviceStatus==='WAITING_SERVICE'&&<Button type="text" onClick={changeSchedule}>Đổi lịch hẹn</Button>}</div></section>
      <section className={styles.nextCard} aria-labelledby="submitted-next-step"><h2 id="submitted-next-step"><TeamOutlined/> {assigned?'Kỹ thuật viên đã được phân công':canFind?'Chọn kỹ thuật viên phù hợp':'Theo dõi phân công kỹ thuật viên'}</h2><p>{assigned?'Yêu cầu đã có kỹ thuật viên phụ trách. Bạn có thể xem lịch và thông tin kỹ thuật viên.':canFind?'Bạn có thể chọn kỹ thuật viên ưu tiên để FixLink gửi lời mời xác nhận.':'FixLink đang xử lý phân công. Bạn có thể kiểm tra trạng thái tại đây.'}</p>{current.assignmentFailureReason&&<p className={styles.failure}>{current.assignmentFailureReason}</p>}{current.autoAssignAt&&!assigned&&<div className={styles.autoAssignment}><h3><ClockCircleOutlined/> Mốc tự động phân công</h3><strong>{new Date(current.autoAssignAt).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})} ngày {new Date(current.autoAssignAt).toLocaleDateString('vi-VN')}</strong><p>Nếu chưa có KTV nhận việc, FixLink sẽ tự phân công cho KTV đủ điều kiện.</p></div>}{assigned?<Button type="primary" block onClick={viewBooking}>Xem KTV và lịch đã phân công <ArrowRightOutlined/></Button>:canFind?<Button type="primary" block loading={matching} onClick={findTechnicians}>Xem kỹ thuật viên phù hợp <ArrowRightOutlined/></Button>:<Button block icon={<ReloadOutlined/>} onClick={refresh}>Cập nhật phân công</Button>}</section>
      <footer className={styles.footer}><Button className={styles.cancelButton} danger onClick={()=>setCancelOpen(true)}>Hủy yêu cầu</Button><div>{(assigned||canFind)&&<Button type="text" icon={<ReloadOutlined/>} onClick={refresh}>Cập nhật trạng thái</Button>}<Button onClick={()=>navigate('/app')}>Về tổng quan</Button></div></footer>
    </>
  }
  if (loading) return <div className={styles.loading}><Spin size="large" /></div>
  return <div className={styles.page}><header className={styles.topbar}><div><a href="/app"><span><ToolOutlined /></span><b>FixLink</b></a><button onClick={() => navigate('/app')}><ArrowLeftOutlined /> Về tổng quan</button></div></header><main className={styles.content}><div className={styles.successHeading}><span className={styles.successIcon}><CheckCircleOutlined/></span><h1>Gửi yêu cầu thành công!</h1><p>FixLink đã tiếp nhận yêu cầu sửa chữa của bạn.</p><small>Mã yêu cầu: <strong>{request?.code}</strong></small></div>{id&&<DispatchCustomerPanel requestId={id} render={renderDispatch}/>}</main><Modal open={cancelOpen} title="Hủy yêu cầu sửa chữa?" okText="Xác nhận hủy" cancelText="Quay lại" okButtonProps={{danger:true,loading:matching}} onCancel={()=>setCancelOpen(false)} onOk={cancel}><p>Dữ liệu vẫn được lưu để tra cứu lịch sử.</p><Input.TextArea rows={4} maxLength={500} showCount value={reason} onChange={event=>setReason(event.target.value)} placeholder="Nhập lý do hủy yêu cầu"/></Modal></div>
}
