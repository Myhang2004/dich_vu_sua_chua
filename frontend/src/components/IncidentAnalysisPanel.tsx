import {CheckOutlined,InfoCircleOutlined,QuestionCircleOutlined,ReloadOutlined,ScanOutlined} from '@ant-design/icons';
import {Alert,App,Button,Checkbox,Select,Space,Spin} from 'antd';
import {useEffect,useRef,useState} from 'react';
import {apiErrorMessage} from '../api/http';
import {analyzeIncident,getAiAnalysis,getAiStatus,getAiUsage,type AiResult,type AiStatus,type AiUsage} from '../features/service-request/incident-ai.api';
import type {ProblemType} from '../features/service-request/service-request.api';
import styles from './IncidentAnalysisPanel.module.scss';
function Sparkles(){return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m10 3 2.1 6.9L19 12l-6.9 2.1L10 21l-2.1-6.9L1 12l6.9-2.1L10 3Z"/><path d="m19 2 .9 3.1L23 6l-3.1.9L19 10l-.9-3.1L15 6l3.1-.9L19 2Z"/></svg>;}
interface Props {deviceTypeId:string;deviceName:string;description:string;images:Array<{uid:string;name:string;file:File}>;problems:ProblemType[];currentProblemId?:string;onApply(id:string):void}
export function IncidentAnalysisPanel({deviceTypeId,deviceName,description,images,problems,currentProblemId,onApply}:Props){
 const {modal}=App.useApp();const [status,setStatus]=useState<AiStatus>(),[usage,setUsage]=useState<AiUsage>(),[selected,setSelected]=useState<string[]>(()=>images.filter(i=>i.file.size<=2*1024*1024).slice(0,2).map(i=>i.uid));
 const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[result,setResult]=useState<AiResult>(),[error,setError]=useState(''),[availableError,setAvailableError]=useState('');
 const [hasRequestKey,setHasRequestKey]=useState(false);
 const [expanded,setExpanded]=useState(false),[dismissed,setDismissed]=useState(false);
 const controller=useRef<AbortController|null>(null),requestKey=useRef<string|null>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const previousDescription=useRef(description);
 useEffect(()=>{
  if(previousDescription.current===description)return;
  previousDescription.current=description;
  controller.current?.abort();if(timer.current)clearTimeout(timer.current);
  setBusy(false);setResult(undefined);setError('');requestKey.current=null;setHasRequestKey(false);setConsent(false);
 },[description]);
 useEffect(()=>{const c=new AbortController();void getAiStatus(c.signal).then(async meta=>{if(c.signal.aborted)return;setStatus(meta);if(meta.enabled)setUsage(await getAiUsage(c.signal));}).catch(e=>{if(!c.signal.aborted)setAvailableError(apiErrorMessage(e));});return()=>{c.abort();controller.current?.abort();if(timer.current)clearTimeout(timer.current);};},[]);
 const refreshUsage=async()=>{try{setUsage(await getAiUsage());}catch{/* Analysis result remains usable if quota refresh fails. */}};
 const run=async()=>{
  controller.current?.abort();if(timer.current)clearTimeout(timer.current);const c=new AbortController();controller.current=c;setBusy(true);setError('');
  requestKey.current??=crypto.randomUUID();
  setHasRequestKey(true);
  try{
   let next=await analyzeIncident({deviceTypeId,description,images:images.filter(i=>selected.includes(i.uid)).map(i=>i.file)},requestKey.current,c.signal);
   const until=Date.now()+45000;
   while(['RESERVED','RUNNING'].includes(next.status)&&Date.now()<until){setResult(next);await new Promise<void>(resolve=>{timer.current=setTimeout(resolve,2000);c.signal.addEventListener('abort',()=>resolve(),{once:true});});if(c.signal.aborted)return;next=await getAiAnalysis(next.id,c.signal);}
   if(c.signal.aborted)return;setResult(next);
   if(next.status==='FAILED')setError('AI chưa phân tích thành công. Bạn có thể tự chọn sự cố hoặc chủ động tạo lượt phân tích mới.');
   else if(next.status==='EXPIRED')setError('Lượt phân tích đã hết hạn xử lý. Bạn có thể tự chọn sự cố hoặc tạo lượt mới.');
   else if(next.status==='RESERVED'||next.status==='RUNNING')setError('Lượt phân tích vẫn đang xử lý. Bấm kiểm tra lại để xem kết quả, không tạo lượt mới.');
   void refreshUsage();
  }catch(e){if(!c.signal.aborted){setError(apiErrorMessage(e));void refreshUsage();}}finally{if(!c.signal.aborted)setBusy(false);}
 };
 const reset=()=>{setResult(undefined);setError('');requestKey.current=null;setHasRequestKey(false);};
 const changeSelected=(ids:string[])=>{setSelected(ids);reset();};
 const prepareRetry=()=>modal.confirm({title:'Phân tích lại sự cố?',content:'Lượt phân tích mới sẽ được tính vào hạn mức khi gửi đến AI, kể cả khi AI gặp lỗi. Bạn cần xác nhận quyền gửi dữ liệu trước khi tiếp tục.',okText:'Tiếp tục',cancelText:'Giữ kết quả hiện tại',onOk:()=>{reset();setConsent(false);setExpanded(true);}});
 const apply=(id:string,name:string)=>{
  if(!problems.some(p=>p.id===id&&p.deviceTypeId===deviceTypeId))return;
  const accept=()=>onApply(id);
  if(currentProblemId&&currentProblemId!==id)modal.confirm({title:'Dùng sự cố AI gợi ý?',content:`Bạn sẽ đổi sang “${name}”. Mô tả đã nhập được giữ nguyên; kỹ thuật viên vẫn cần kiểm tra thực tế.`,okText:'Dùng gợi ý',cancelText:'Giữ lựa chọn cũ',onOk:accept});else accept();
 };
 if(status&&!status.enabled)return null;
 if(!status)return availableError?<section className={styles.panel}><p className={styles.notice}><InfoCircleOutlined/> Chưa kiểm tra được tính khả dụng của AI. Bạn vẫn có thể tự chọn sự cố và đặt dịch vụ.</p></section>:null;
 const missing=!deviceTypeId||description.trim().length<3||!selected.length||!problems.length;
 const terminal=result&&['SUCCEEDED','FAILED','EXPIRED'].includes(result.status);
 const succeeded=result?.status==='SUCCEEDED'&&!result.contentExpired;
 if(dismissed)return <section className={styles.panel}><Button type="text" icon={<Sparkles/>} onClick={()=>setDismissed(false)}>Mở lại trợ lý AI FixLink</Button></section>;
 return <section className={`${styles.panel} ${!expanded&&!hasRequestKey?styles.compact:''}`} aria-label="Trợ lý AI FixLink" aria-busy={busy}>
  <header className={styles.header}>
   <span className={styles.avatar}><Sparkles/></span>
   <div className={styles.intro}><h3>Trợ lý AI FixLink</h3><p>{succeeded?'Gợi ý từ ảnh và mô tả của bạn':`Giúp bạn nhận diện sự cố ${deviceName||'thiết bị'}.`}</p></div>
   {succeeded&&<span className={styles.status}><CheckOutlined/> Đã phân tích</span>}
  </header>
  {!expanded&&!hasRequestKey&&<Button type="primary" block icon={<Sparkles/>} onClick={()=>setExpanded(true)}>Phân tích sự cố bằng AI</Button>}
  {expanded&&!busy&&!succeeded&&<div className={styles.prepare}>
   {images.length>0&&<div className={styles.imageField}><label htmlFor="ai-image-select">Ảnh để phân tích <span>· Tối đa 2 ảnh, mỗi ảnh 2 MB</span></label><Select id="ai-image-select" mode="multiple" value={selected} disabled={busy} maxCount={2} onChange={changeSelected} options={images.map(i=>({value:i.uid,label:i.name+(i.file.size>2*1024*1024?' — vượt 2 MB':''),disabled:i.file.size>2*1024*1024}))}/></div>}
   <Checkbox checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}>Tôi đồng ý gửi ảnh và mô tả đến Google Gemini để phân tích. Ảnh và mô tả không chứa thông tin cá nhân; dữ liệu Free Tier có thể được dùng để cải thiện sản phẩm.</Checkbox>
   <Space wrap><Button type="primary" icon={<Sparkles/>} disabled={!consent||missing||(!hasRequestKey&&usage?.remaining===0)} onClick={()=>void run()}>{hasRequestKey?'Kiểm tra lại lượt phân tích':'Phân tích sự cố'}</Button>{terminal&&<Button type="text" icon={<ReloadOutlined/>} disabled={usage?.remaining===0} onClick={prepareRetry}>Phân tích lại</Button>}</Space>
   {missing&&<small className={styles.hint}>Chọn thiết bị, nhập mô tả và chọn ảnh phù hợp. Bạn vẫn có thể tự chọn sự cố để tiếp tục.</small>}
  </div>}
  {busy&&<div className={styles.processing} role="status"><Spin/><div><strong>AI đang phân tích sự cố</strong><p>Đang xem ảnh và đối chiếu với danh mục sự cố…</p></div></div>}
  {error&&<Alert className={styles.error} type="warning" showIcon message={error}/>}
  {succeeded&&<div className={styles.results} aria-live="polite">
   {result.suggestions?.length?result.suggestions.map(item=><article className={styles.suggestion} key={item.problemTypeId}>
    <span className={styles.eyebrow}><Sparkles/> Sự cố đề xuất</span><h4>{item.name}</h4><p>{item.explanation}</p>
    {currentProblemId===item.problemTypeId?<div className={styles.applied} role="status"><CheckOutlined/> Đã áp dụng gợi ý</div>:<Button type="primary" icon={<CheckOutlined/>} onClick={()=>apply(item.problemTypeId,item.name)}>Áp dụng gợi ý</Button>}
   </article>):<p className={styles.empty}>{result.deviceMatch==='MISMATCH'?'Ảnh có thể không khớp thiết bị đã chọn. Hãy kiểm tra lại ảnh hoặc tự chọn sự cố.':'Chưa đủ căn cứ để đề xuất sự cố. Bạn có thể bổ sung thông tin hoặc tự chọn.'}</p>}
   {!!result.observations?.length&&<section className={styles.observations}><h4><ScanOutlined/> Dấu hiệu ghi nhận</h4><ul>{result.observations.map((text,index)=><li key={index}><span className={styles.dot}/><span>{text}</span></li>)}</ul></section>}
   {!!result.questions?.length&&<section className={styles.questions}><h4><QuestionCircleOutlined/> Cần kiểm tra thêm</h4><ul>{result.questions.map((text,index)=><li key={index}>{text}</li>)}</ul></section>}
  </div>}
  {succeeded&&<nav className={styles.actions} aria-label="Thao tác với gợi ý AI"><Button type="text" icon={<ReloadOutlined/>} disabled={busy||usage?.remaining===0} onClick={prepareRetry}>Phân tích lại</Button><Button type="text" onClick={()=>setDismissed(true)}>Bỏ qua gợi ý</Button></nav>}
  <footer className={styles.footer}>
   {usage&&<details className={styles.quota}><summary>Còn <strong>{usage.remaining}/{usage.dailyLimit}</strong> lượt hôm nay <span>Chi tiết hạn mức</span></summary><div><p>Hạn mức nội bộ FixLink: {usage.dailyLimit} lượt/ngày cho tài khoản này.</p><p>Đặt lại lúc {new Date(usage.resetAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})} (giờ Việt Nam).</p><p>Lượt đã tiếp nhận vẫn được tính nếu AI lỗi. Xem lại kết quả đã lưu không tạo lượt phân tích mới.</p></div></details>}
   <p className={styles.notice}><InfoCircleOutlined/><span>Kết quả AI chỉ mang tính tham khảo. Kỹ thuật viên sẽ kiểm tra thực tế.</span></p>
  </footer>
 </section>;
}
