import {Alert,Button,Collapse,Empty,Space,Tag,Timeline} from 'antd'
import {useState} from 'react'
import {http} from '../api/http'
import {apiErrorMessage} from '../api/http'
import type {ApiSuccess} from '../types/api'
import {assignmentLabels,sourceLabels,type AssignmentFields} from '../features/assignment/assignment.api'
interface Event{id:string;action:string;note:string|null;scheduleVersion:number;createdAt:string;metadata:{source?:string}|null}
const labels:Record<string,string>={REQUEST_CANCELLED:'Khách hủy yêu cầu và vô hiệu hóa phân công',PREFERRED_INVITED:'Đã gửi lời mời ưu tiên',PREFERRED_EXPIRED:'Lời mời ưu tiên hết hạn',PREFERRED_REJECTED:'KTV ưu tiên từ chối',OPEN_FOR_CLAIM:'Mở việc cho KTV tự nhận',ASSIGNED:'Đã phân công',NEEDS_ADMIN:'Cần Admin hỗ trợ',TECHNICIAN_UNABLE:'KTV báo không thể thực hiện',SCHEDULE_CHANGED:'Khách đổi lịch',SCHEDULE_CHANGED_TECHNICIAN_RETAINED:'Đổi lịch và giữ KTV hiện tại'}
export function AssignmentHistory({request}:{request:AssignmentFields&{id:string}}){
  const [events,setEvents]=useState<Event[]>([]);const [loading,setLoading]=useState(false);const [error,setError]=useState('')
  const load=async()=>{try{setLoading(true);setEvents((await http.get<ApiSuccess<Event[]>>('/assignment/requests/'+request.id+'/history')).data.data);setError('')}catch(e){setError(apiErrorMessage(e))}finally{setLoading(false)}}
  return <Collapse size="small" style={{marginBottom:14}} onChange={keys=>{if(keys.length)void load()}} items={[{key:'dispatch',label:'Phân công KTV · '+(assignmentLabels[request.assignmentStatus??'']??'Chưa có'),children:<><Space wrap><Tag>Lịch phiên bản {request.scheduleVersion??1}</Tag>{request.assignmentSource&&<Tag>{sourceLabels[request.assignmentSource]}</Tag>}<Button size="small" loading={loading} onClick={()=>void load()}>Cập nhật</Button></Space>{request.autoAssignAt&&<p>Mốc tự phân công: {new Date(request.autoAssignAt).toLocaleString('vi-VN')} · {request.autoAssignLeadHours} giờ trước lịch hẹn</p>}{request.assignmentFailureReason&&<Alert type="warning" message={request.assignmentFailureReason}/>} {error?<Alert type="error" message={error}/>:events.length===0?<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có lịch sử phân công mới"/>:<Timeline items={events.map(event=>({children:<><b>{labels[event.action]??event.action}</b><p>{new Date(event.createdAt).toLocaleString('vi-VN')} · Lịch v{event.scheduleVersion}{event.metadata?.source?' · '+sourceLabels[event.metadata.source]:''}</p>{event.note&&<p>{event.note}</p>}</>}))}/>}</>}]} />
}
