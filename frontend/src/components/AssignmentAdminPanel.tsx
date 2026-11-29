import {Alert,App,Button,Card,Modal,Radio,Select,Space,Tag} from 'antd'
import {useCallback,useEffect,useState} from 'react'
import type {ReactNode} from 'react'
import {CalendarOutlined,CheckCircleOutlined,ClockCircleOutlined,ControlOutlined,ExclamationCircleOutlined,InfoCircleOutlined,ReloadOutlined,RightOutlined,TeamOutlined} from '@ant-design/icons'
import {getAssignmentPolicy,saveAssignmentPolicy,needsHelp,retryAssignment,assignmentCandidates,type NeedsHelp} from '../features/assignment/assignment.api'
import {apiErrorMessage} from '../api/http'
import styles from './AssignmentAdminPanel.module.scss'
import policyStyles from './AssignmentPolicySettings.module.scss'
export function AssignmentAdminPanel({compact=false,extraAttention,extraCount=0,onCountChange}:{compact?:boolean;extraAttention?:ReactNode;extraCount?:number;onCountChange?(count:number):void}){
  const {message}=App.useApp();const [items,setItems]=useState<NeedsHelp[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [selected,setSelected]=useState<NeedsHelp>();const [candidates,setCandidates]=useState<Array<{id:string;name:string;score:number}>>([]);const [technician,setTechnician]=useState<string>()
  const load=useCallback(async()=>{try{setItems(await needsHelp());setError('')}catch(e){setError(apiErrorMessage(e))}finally{setLoading(false)}},[]);useEffect(()=>{const first=window.setTimeout(()=>void load(),0);const refresh=()=>{if(document.visibilityState==='visible')void load()};const timer=window.setInterval(refresh,30000);window.addEventListener('focus',refresh);return()=>{window.clearTimeout(first);window.clearInterval(timer);window.removeEventListener('focus',refresh)}},[load])
  useEffect(()=>{onCountChange?.(items.length)},[items.length,onCountChange])
  const assign=async()=>{if(!selected)return;try{setBusy(true);await retryAssignment(selected.id,selected.scheduleVersion,technician);setSelected(undefined);await load();message.success('Đã kiểm tra lại khả dụng và xử lý phân công')}catch(e){message.error(apiErrorMessage(e))}finally{setBusy(false)}}
  const open=async(item:NeedsHelp)=>{try{setBusy(true);setCandidates(await assignmentCandidates(item.id));setTechnician(undefined);setSelected(item)}catch(e){message.error(apiErrorMessage(e))}finally{setBusy(false)}}
  const assignmentModal=<Modal open={Boolean(selected)} title="Phân công lại theo điều kiện hiện tại" onCancel={()=>setSelected(undefined)} onOk={()=>void assign()} confirmLoading={busy} okText="Phân công" cancelText="Quay lại"><p>{selected?.title}</p><Select allowClear style={{width:'100%'}} value={technician} onChange={setTechnician} placeholder="Tự chọn người phù hợp nhất bằng Matching" options={candidates.map(c=>({value:c.id,label:c.name+' · '+c.score.toFixed(1)+' điểm'}))}/><p>Chỉ gán KTV đủ điều kiện; nếu không có người, yêu cầu tiếp tục chờ Admin hỗ trợ.</p></Modal>
  if(!items.length&&!error&&!selected&&!extraCount)return null
  if(compact)return <section className={styles.panel} aria-labelledby="admin-attention-title">
    <div className={styles.heading}><h2 id="admin-attention-title"><ExclamationCircleOutlined/> Cần xử lý <span>{items.length+extraCount}</span></h2><Button type="text" size="small" icon={<ReloadOutlined/>} onClick={()=>void load()}>Làm mới</Button></div>
    {error&&<Alert type="warning" showIcon message="Chưa cập nhật được danh sách" description={error}/>}
    {items.map(item=>{const expired=new Date(item.preferredStartAt).getTime()<Date.now();return <article className={styles.row} key={item.id}>
      <span className={styles.rowIcon}>{expired?<CalendarOutlined/>:<TeamOutlined/>}</span>
      <div className={styles.description}><strong>{expired?'Yêu cầu quá thời gian mong muốn':'Chưa có kỹ thuật viên phù hợp'}</strong><p>{item.title}</p><small>{new Date(item.preferredStartAt).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',year:'numeric'})}{item.assignmentFailureReason?' · '+item.assignmentFailureReason:''}</small></div>
      <div className={styles.actions}><Button type="text" disabled={busy} onClick={()=>void open(item)}>Xử lý <RightOutlined/></Button><a href={'/admin/requests/'+item.id}>Chi tiết</a></div>
    </article>})}
    {extraAttention}{assignmentModal}
  </section>
  return <Card size="small" title={<>Yêu cầu cần hỗ trợ phân công <Tag color={items.length?'orange':'default'}>{items.length}</Tag></>} loading={loading} style={{margin:'16px 0'}} extra={<Button size="small" onClick={()=>void load()}>Làm mới</Button>}>
    {error&&<Alert type="warning" showIcon message="Chưa cập nhật được danh sách" description={error}/>}
    {!error&&items.length===0?<span style={{color:'#72847e'}}>Hiện không có yêu cầu chờ hỗ trợ phân công.</span>:items.map(item=><div key={item.id} style={{marginTop:12,paddingTop:12,borderTop:'1px solid #edf1ef'}}><Space wrap><b>{item.code} · {item.title}</b><Button disabled={busy} onClick={()=>void open(item)}>Xử lý phân công</Button></Space><p>{new Date(item.preferredStartAt).toLocaleString('vi-VN')} · {item.assignmentFailureReason}</p><Button href={'/admin/requests/'+item.id}>Chi tiết / liên hệ khách đổi lịch</Button></div>)}
    {assignmentModal}
  </Card>
}

export function AssignmentPolicySettings({onCancel}:{onCancel?:()=>void}={}){
  const {message}=App.useApp();const [hours,setHours]=useState<12|24>();const [saved,setSaved]=useState<12|24>();const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const load=useCallback(async()=>{try{const policy=await getAssignmentPolicy();setHours(policy.autoAssignLeadHours);setSaved(policy.autoAssignLeadHours);setError('')}catch(e){setError(apiErrorMessage(e))}},[]);
  useEffect(()=>{const first=window.setTimeout(()=>void load(),0);return()=>window.clearTimeout(first)},[load]);
  const save=async()=>{if(!hours)return;try{setBusy(true);await saveAssignmentPolicy(hours);setSaved(hours);message.success('Đã lưu cấu hình phân công. Chỉ áp dụng cho yêu cầu mới.')}catch(e){message.error(apiErrorMessage(e))}finally{setBusy(false)}};
  return <div className={policyStyles.content}>
    {error&&<Alert type="error" showIcon message={error} action={<Button size="small" onClick={()=>void load()}>Thử lại</Button>}/>}
    <h3 id="assignment-lead-label">Tự phân công trước lịch hẹn</h3>
    <Radio.Group className={policyStyles.options} aria-labelledby="assignment-lead-label" value={hours} disabled={!hours||busy} onChange={event=>setHours(event.target.value)}>
      {([12,24] as const).map(value=><Radio.Button key={value} value={value} className={policyStyles.option}>
        <span className={policyStyles.optionTop}><ClockCircleOutlined/>{hours===value?<CheckCircleOutlined/>:<span className={policyStyles.dot}/>}</span>
        <strong>{value} giờ</strong><small>Trước lịch hẹn</small>
      </Radio.Button>)}
    </Radio.Group>
    <div className={policyStyles.scope}><b><InfoCircleOutlined/> Phạm vi áp dụng</b><p>Chỉ áp dụng cho yêu cầu mới. Các yêu cầu đang xử lý giữ nguyên mốc phân công đã lưu.</p></div>
    <div className={policyStyles.response}><p>Thời hạn phản hồi của KTV ưu tiên (không thay đổi)</p><div>
      <article><strong>30 phút</strong><span>Trên 24 giờ</span></article><article><strong>15 phút</strong><span>Từ 2–24 giờ</span></article><article><strong>5 phút</strong><span>Dưới 2 giờ</span></article>
    </div></div>
    <footer className={policyStyles.footer}>{onCancel&&<Button disabled={busy} onClick={onCancel}>Quay lại</Button>}<Button type="primary" disabled={!hours||hours===saved} loading={busy} onClick={()=>void save()}>Lưu cấu hình</Button></footer>
  </div>;
}

export function AssignmentPolicyModal({open,onClose}:{open:boolean;onClose:()=>void}){
  return <Modal className={policyStyles.modal} width={460} centered open={open} onCancel={onClose} footer={null} destroyOnHidden title={<div className={policyStyles.heading}><span><ControlOutlined/></span><div><h2>Cấu hình phân công</h2><p>Thiết lập mốc tự động phân công KTV.</p></div></div>}>
    {open&&<AssignmentPolicySettings onCancel={onClose}/>}
  </Modal>
}
