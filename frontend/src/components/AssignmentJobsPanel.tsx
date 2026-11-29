import {CalendarOutlined,EnvironmentOutlined,ClockCircleOutlined} from '@ant-design/icons'
import {Alert,App,Button,Card,Empty,Space,Tag} from 'antd'
import {useCallback,useEffect,useRef,useState} from 'react'
import {openJobs,claimJob,type OpenJob} from '../features/assignment/assignment.api'
import {apiErrorMessage} from '../api/http'
import styles from './AssignmentJobsPanel.module.scss'

const dateTime=(value:string)=>new Date(value).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',year:'numeric'})
const slot=(job:OpenJob)=>`${dateTime(job.preferredStartAt)} – ${new Date(job.preferredEndAt).toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit'})}`
const remaining=(deadline:string,now:number)=>{const minutes=Math.ceil((new Date(deadline).getTime()-now)/60000);if(minutes<=0)return 'Đã hết hạn';if(minutes<60)return `Còn ${minutes} phút`;const hours=Math.floor(minutes/60),rest=minutes%60;return `Còn ${hours} giờ${rest?` ${rest} phút`:''}`}

export function AssignmentJobsPanel({onAssigned}:{onAssigned:()=>void}){
  const {message,modal}=App.useApp()
  const [jobs,setJobs]=useState<OpenJob[]>([])
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [now,setNow]=useState(()=>Date.now())
  const sequence=useRef(0)
  const load=useCallback(async()=>{
    const current=++sequence.current
    try{const next=await openJobs();if(current===sequence.current){setJobs(next);setError('');setNow(Date.now())}}
    catch(e){if(current===sequence.current)setError(apiErrorMessage(e))}
    finally{if(current===sequence.current)setLoading(false)}
  },[])
  useEffect(()=>{
    const first=window.setTimeout(()=>void load(),0)
    const refresh=()=>{if(document.visibilityState==='visible'){setNow(Date.now());void load()}}
    const timer=window.setInterval(refresh,15000)
    window.addEventListener('focus',refresh)
    return()=>{++sequence.current;window.clearTimeout(first);window.clearInterval(timer);window.removeEventListener('focus',refresh)}
  },[load])
  const claim=(job:OpenJob)=>modal.confirm({
    title:'Xác nhận nhận công việc',
    content:<><p><b>{job.title}</b></p><p>{slot(job)}</p><p>Công việc sẽ được thêm vào lịch làm việc của bạn. Vui lòng bảo đảm có thể đến đúng giờ.</p></>,
    okText:'Xác nhận nhận việc',cancelText:'Quay lại',
    async onOk(){
      if(new Date(job.autoAssignAt).getTime()<=Date.now()){message.warning('Đã hết hạn tự nhận công việc. Danh sách sẽ được cập nhật.');await load();return}
      try{setBusy(job.id);await claimJob(job.id,job.scheduleVersion);setJobs(items=>items.filter(item=>item.id!==job.id));message.success('Đã nhận công việc và thông báo cho khách hàng.');onAssigned();await load()}
      catch(e){message.error(apiErrorMessage(e));await load()}
      finally{setBusy('')}
    },
  })
  const available=jobs.filter(job=>new Date(job.autoAssignAt).getTime()>now)
  return <Card title="Việc phù hợp" extra={<Button onClick={()=>void load()}>Làm mới</Button>} loading={loading} className={styles.panel}>
    <p className={styles.intro}>Các yêu cầu sửa chữa phù hợp với chuyên môn, khu vực và lịch làm việc của bạn.</p>
    {error&&<Alert type="warning" showIcon message="Chưa cập nhật được danh sách" description={error}/>}
    {!available.length?<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có công việc phù hợp đang mở"/>:<Space orientation="vertical" size="middle" style={{width:'100%'}}>{available.map(job=><article key={job.id} className={styles.job}>
      <div className={styles.heading}><strong>{job.title}</strong><Tag color="success">Có thể nhận</Tag></div>
      <small className={styles.code}>{job.code}</small>
      <p><CalendarOutlined/><span>{slot(job)}</span></p>
      <p><EnvironmentOutlined/><span>{[job.district,job.city].filter(Boolean).join(', ')}</span></p>
      {job.description&&<p className={styles.description}>{job.description}</p>}
      <div className={styles.deadline}><ClockCircleOutlined/><div><strong>Hạn nhận: {dateTime(job.autoAssignAt)}</strong><span>{remaining(job.autoAssignAt,now)}</span><span>Sau thời điểm này, hệ thống sẽ tự phân công nếu chưa có KTV nhận.</span></div></div>
      <Button type="primary" block loading={busy===job.id} disabled={Boolean(busy)&&busy!==job.id} onClick={()=>claim(job)}>Nhận công việc</Button>
    </article>)}</Space>}
  </Card>
}
