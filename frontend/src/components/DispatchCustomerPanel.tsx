import {Alert,App,Button,Card,Modal,Space,Tag} from 'antd'
import {RepairSchedulePicker} from './RepairSchedulePicker'
import {useCallback,useEffect,useState} from 'react'
import type {ReactNode} from 'react'
import {useNavigate} from 'react-router-dom'
import {getServiceRequest,updatePreferredSchedule,type ServiceRequest} from '../features/service-request/service-request.api'
import {listBookings} from '../features/booking/booking.api'
import {assignmentLabels,sourceLabels} from '../features/assignment/assignment.api'
import {apiErrorMessage} from '../api/http'
export interface DispatchCustomerView {request:ServiceRequest;refresh():void;changeSchedule():void;viewBooking():void}
export function DispatchCustomerPanel({requestId,render}:{requestId:string;render?:(view:DispatchCustomerView)=>ReactNode}){
  const {message}=App.useApp();const navigate=useNavigate();const [request,setRequest]=useState<ServiceRequest>();const [error,setError]=useState('');const [open,setOpen]=useState(false);const [start,setStart]=useState('');const [end,setEnd]=useState('');const [busy,setBusy]=useState(false)
  const load=useCallback(async()=>{try{setRequest(await getServiceRequest(requestId));setError('')}catch(e){setError(apiErrorMessage(e))}},[requestId]);useEffect(()=>{const first=window.setTimeout(()=>void load(),0);const timer=window.setInterval(()=>void load(),30000);return()=>{window.clearTimeout(first);clearInterval(timer)}},[load])
  const change=async()=>{const a=new Date(start),b=new Date(end);if(!start||!end||a<=new Date()||b<=a){message.warning('Chọn lịch tương lai, giờ kết thúc sau giờ bắt đầu');return}try{setBusy(true);await updatePreferredSchedule(requestId,a.toISOString(),b.toISOString());message.success('Đã đổi lịch; hệ thống giữ KTV nếu còn phù hợp, nếu không sẽ phân công lại.');setOpen(false);await load();navigate('/app')}catch(e){message.error(apiErrorMessage(e))}finally{setBusy(false)}}
  const view=async()=>{try{const booking=(await listBookings()).items.find(b=>b.serviceRequest.id===requestId&&b.status==='ACCEPTED');if(booking)navigate('/bookings/'+booking.id);else navigate('/app')}catch(e){message.error(apiErrorMessage(e))}}
  const scheduleModal=<Modal open={open} title="Đổi lịch hẹn" onCancel={()=>setOpen(false)} onOk={()=>void change()} confirmLoading={busy} okText="Cập nhật lịch" cancelText="Quay lại"><p>Hệ thống kiểm tra KTV hiện tại với lịch mới trước khi quyết định có cần phân công lại.</p><RepairSchedulePicker start={start} end={end} onChange={(a,b)=>{setStart(a);setEnd(b)}}/></Modal>
  if(render&&request&&!error)return <>{render({request,refresh:()=>void load(),changeSchedule:()=>setOpen(true),viewBooking:()=>void view()})}{scheduleModal}</>
  if(error)return <Alert type="error" message={error}/>
  if(!request?.assignmentStatus)return null
  return <Card size="small" style={{margin:'16px 0'}} title="Phân công kỹ thuật viên"><Space wrap><Tag color={request.assignmentStatus==='NEEDS_ADMIN'?'volcano':'green'}>{assignmentLabels[request.assignmentStatus]}</Tag>{request.assignmentSource&&<span>{sourceLabels[request.assignmentSource]}</span>}</Space>{request.assignmentFailureReason&&<p>{request.assignmentFailureReason}</p>}<p>Lịch: {new Date(request.preferredStartAt).toLocaleString('vi-VN')}</p>{request.autoAssignAt&&request.assignmentStatus!=='ASSIGNED'&&<p>Mốc tự phân công: {new Date(request.autoAssignAt).toLocaleString('vi-VN')} ({request.autoAssignLeadHours} giờ trước lịch hẹn).</p>}<Space wrap><Button onClick={()=>void load()}>Cập nhật phân công</Button>{request.assignmentStatus==='ASSIGNED'&&<Button type="primary" onClick={()=>void view()}>Xem KTV và lịch đã phân công</Button>}{request.serviceStatus==='WAITING_SERVICE'&&<Button onClick={()=>setOpen(true)}>Đổi lịch hẹn</Button>}</Space>{scheduleModal}</Card>
}
