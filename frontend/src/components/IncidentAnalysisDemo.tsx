import {ExperimentOutlined,ReloadOutlined} from '@ant-design/icons'
import {Alert,App,Button,Empty,Space,Tag} from 'antd'
import {useEffect,useRef,useState} from 'react'
import {demoIncidentAnalysisProvider,type IncidentAnalysisInput,type IncidentAnalysisResult} from '../features/service-request/incident-analysis-demo'
import styles from './IncidentAnalysisDemo.module.scss'

export function IncidentAnalysisDemo({input,currentProblemId,onApply}:{input:IncidentAnalysisInput;currentProblemId?:string;onApply:(id:string)=>void}){
 const {modal}=App.useApp();const [busy,setBusy]=useState(false),[result,setResult]=useState<IncidentAnalysisResult>(),[error,setError]=useState('');const controller=useRef<AbortController|null>(null)
 useEffect(()=>()=>controller.current?.abort(),[])
 const analyze=async()=>{
  controller.current?.abort();const run=new AbortController();controller.current=run;setBusy(true);setResult(undefined);setError('')
  try{const next=await demoIncidentAnalysisProvider.analyze(input,run.signal);if(!run.signal.aborted)setResult(next)}catch(e){if(!run.signal.aborted)setError(e instanceof Error?e.message:'Chưa chạy được minh họa. Bạn vẫn có thể tự chọn sự cố.')}finally{if(!run.signal.aborted)setBusy(false)}
 }
 const disabled=!input.deviceTypeId||!input.imageCount||!input.problems.length
 const apply=(id:string,name:string)=>{
  if(currentProblemId&&currentProblemId!==id){modal.confirm({title:'Thay loại sự cố đang chọn?',content:`Bạn sẽ đổi sang “${name}”. Đây là lựa chọn từ kết quả mẫu, chưa được AI phân tích. Mô tả bạn đã nhập được giữ nguyên.`,okText:'Dùng gợi ý mẫu',cancelText:'Giữ lựa chọn cũ',onOk:()=>onApply(id)})}
  else onApply(id)
 }
 return <section className={styles.panel} aria-label="Minh họa hỗ trợ nhận diện sự cố từ ảnh">
  <div className={styles.heading}><div><ExperimentOutlined/><h3>Hỗ trợ nhận diện sự cố từ ảnh</h3></div><Tag color="gold">Minh họa · Chưa tích hợp AI</Tag></div>
  <p>Trải nghiệm trước cách nhận gợi ý sau khi thêm ảnh. Bạn vẫn có thể tự chọn sự cố và tiếp tục đặt lịch bình thường.</p>
  <Button type="primary" icon={result?<ReloadOutlined/>:<ExperimentOutlined/>} loading={busy} disabled={disabled} onClick={()=>void analyze()}>{busy?'Đang chạy minh họa…':result?'Xem lại kết quả mẫu':'Phân tích ảnh · Minh họa'}</Button>
  {disabled&&<small className={styles.hint}>{!input.deviceTypeId?'Chọn loại thiết bị trước.':!input.imageCount?'Thêm ít nhất một ảnh để mở phần minh họa.':'Chờ danh mục sự cố tải xong.'}</small>}
  {error&&<Alert style={{marginTop:12}} type="warning" message={error}/>}
  {result&&<div className={styles.results} aria-live="polite">
   <Alert type="info" showIcon message="Đây là kết quả mẫu, chưa sử dụng AI phân tích ảnh" description={result.notice}/>
   {result.suggestions.length?result.suggestions.map(item=><article key={item.problemTypeId}><div><strong>{item.name}</strong><Tag>Mẫu trong danh mục</Tag></div><p>{item.explanation}</p><Button size="small" disabled={currentProblemId===item.problemTypeId} onClick={()=>apply(item.problemTypeId,item.name)}>{currentProblemId===item.problemTypeId?'Đang chọn sự cố này':'Dùng gợi ý mẫu'}</Button></article>):<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có sự cố mẫu cho thiết bị này. Bạn có thể tự chọn sự cố."/>}
   <Space wrap><Button onClick={()=>{setResult(undefined);setError('')}}>Bỏ qua, tự chọn sự cố</Button></Space>
  </div>}
 </section>
}
