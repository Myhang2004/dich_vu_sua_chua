import {Alert,Button,Space} from 'antd'
import {InspectionReviewPanel} from './InspectionReviewPanel'
import {useCallback,useEffect,useState} from 'react'
import {Link,useParams,useSearchParams} from 'react-router-dom'
import {http,apiErrorMessage} from '../api/http'
import type {ApiSuccess} from '../types/api'
import {CheckCircleOutlined,ClockCircleOutlined,LoadingOutlined,ReloadOutlined} from '@ant-design/icons'
import returnStyles from './PaypalReturnPage.module.scss'

interface Payment {id:string;requestId:string;purpose:'INSPECTION'|'REPAIR';status:string;paid:boolean;amountVnd:string;amountUsd:string;approvalUrl?:string|null}
export interface PaypalPreview {enabled:boolean;purpose?:'INSPECTION'|'REPAIR';amountVnd?:string;amountUsd?:string;transaction?:{id:string;status:string}|null}
const base='/payments/paypal'
export function usePaypalInspectionPreview(requestId:string,enabled:boolean,revision=0,purpose:'INSPECTION'|'REPAIR'='INSPECTION'){
  const [preview,setPreview]=useState<PaypalPreview>()
  useEffect(()=>{if(!enabled)return;let active=true;http.get<ApiSuccess<PaypalPreview>>(`${base}/${purpose==='REPAIR'?'repair':'inspection'}/${requestId}`).then(r=>{if(active)setPreview(r.data.data)}).catch(()=>{/* Disabled deployments retain legacy options. */});return()=>{active=false}},[requestId,enabled,revision,purpose])
  return preview
}
export function PaypalInspectionPanel({requestId,preview,compact=false}:{requestId:string;preview:PaypalPreview;compact?:boolean}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const start=async()=>{setBusy(true);setError('');try{const r=await http.post<ApiSuccess<Payment>>(`${base}/${preview.purpose==='REPAIR'?'repair':'inspection'}/${requestId}/orders`,{},{timeout:45000});const p=r.data.data;if(p.approvalUrl)window.location.assign(p.approvalUrl);else window.location.assign(`/payments/paypal/${p.id}`)}catch(e){setError(apiErrorMessage(e))}finally{setBusy(false)}}
  if(!preview?.enabled)return null
  const pending=Boolean(preview.transaction&&!['FAILED','CANCELLED','EXPIRED','COMPLETED'].includes(preview.transaction.status))
  if(compact)return <section style={{marginTop:16}}><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,fontSize:13,marginBottom:12}}><span style={{color:'#627269'}}>Số tiền thanh toán thử nghiệm</span><strong style={{fontSize:18}}>{preview.amountUsd} USD</strong></div><div style={{background:'#fff9e9',borderRadius:8,padding:'9px 11px',color:'#856822',fontSize:12,lineHeight:1.6,marginBottom:16}}>ⓘ PayPal Sandbox — Không sử dụng tiền thật.<br/>Tỷ giá thử nghiệm: 25.000đ/USD. Số tiền: {Number(preview.amountVnd??0).toLocaleString('vi-VN')}đ.</div>{pending&&<p style={{fontSize:12}}>Bạn có giao dịch chưa hoàn tất. Tiếp tục hoặc kiểm tra giao dịch này trước khi chọn phương thức khác.</p>}{error&&<Alert style={{marginBottom:12}} type="error" message={error}/>}<Button type="primary" block style={{height:'auto',minHeight:44,borderRadius:8,fontWeight:650,boxShadow:'none',whiteSpace:'normal'}} loading={busy} onClick={()=>void start()}>{pending?'Tiếp tục thanh toán PayPal':'Thanh toán thử bằng PayPal →'}</Button>{preview.transaction&&<p style={{margin:'9px 0',fontSize:12}}><Link to={`/payments/paypal/${preview.transaction.id}`}>Kiểm tra giao dịch</Link></p>}</section>
  return <section style={{padding:16,marginTop:14,borderRadius:12,background:'#f3f8f6'}}>
    <Alert type="warning" showIcon message="Thanh toán thử bằng tài khoản PayPal Sandbox, không dùng tiền thật"/>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:16,flexWrap:'wrap',margin:'16px 0'}}><span>Số tiền thanh toán thử</span><strong style={{fontSize:22}}>{preview.amountUsd} USD</strong></div>
    <p style={{fontSize:13,color:'#72847e',marginTop:0}}>{Number(preview.amountVnd??0).toLocaleString('vi-VN')}đ · Tỷ lệ thử nghiệm 25.000 VND/USD.</p>
    {pending&&<p style={{fontSize:13}}>Bạn có giao dịch PayPal chưa hoàn tất. Tiếp tục hoặc kiểm tra giao dịch này trước khi thanh toán bằng phương thức khác.</p>}
    {error&&<Alert style={{marginBottom:12}} type="error" message={error}/>}
    <Space wrap><Button type="primary" loading={busy} onClick={()=>void start()}>{pending?'Tiếp tục thanh toán PayPal':'Thanh toán thử bằng PayPal'}</Button>{preview.transaction&&<Link to={`/payments/paypal/${preview.transaction.id}`}>Kiểm tra giao dịch</Link>}</Space>
  </section>
}
export function PaypalReturnPage(){
  const {id}=useParams(),[params]=useSearchParams();const [payment,setPayment]=useState<Payment>(),[busy,setBusy]=useState(false),[error,setError]=useState('')
  // This switch exists only in the isolated Vite test configuration, never main.
  const webhookOnly=import.meta.env.VITE_PAYPAL_WEBHOOK_ONLY_TEST==='true'&&window.location.hostname==='127.0.0.1'&&window.location.port==='5174'
  const capture=useCallback(async()=>{if(webhookOnly)return;setBusy(true);setError('');try{const r=await http.post<ApiSuccess<Payment>>(`${base}/transactions/${id}/capture`,{},{timeout:45000});setPayment(r.data.data)}catch(e){setError(apiErrorMessage(e))}finally{setBusy(false)}},[id,webhookOnly])
  useEffect(()=>{if(!webhookOnly&&params.has('token')&&!params.has('cancelled'))return;let active=true;const read=()=>http.get<ApiSuccess<Payment>>(`${base}/transactions/${id}`).then(r=>{if(active){setPayment(r.data.data);setError('')}}).catch(e=>{if(active)setError(apiErrorMessage(e))});void read();const timer=webhookOnly?window.setInterval(()=>void read(),5000):undefined;return()=>{active=false;if(timer!==undefined)window.clearInterval(timer)}},[id,params,webhookOnly])
  useEffect(()=>{if(!webhookOnly&&params.has('token')&&!params.has('cancelled'))void capture()},[params,capture,webhookOnly])
  if(webhookOnly)return <main style={{maxWidth:650,margin:'60px auto',padding:24}}><h2>Kiểm thử webhook · PayPal Sandbox</h2><Alert type="warning" showIcon message="Chỉ dành cho bản test 5174 — không phải tiền thật" description="Trang này chỉ đọc trạng thái mỗi 5 giây, không gọi API capture. Backend phải xử lý thanh toán từ webhook PayPal."/>{payment&&<p>{Number(payment.amountVnd).toLocaleString('vi-VN')}đ ≈ {payment.amountUsd} USD · {payment.status}</p>}{payment?.paid?<Alert style={{marginTop:16}} type="success" showIcon message="Đã ghi nhận thanh toán" description="Trang thử nghiệm không gọi capture. Cần đối chiếu sự kiện webhook PROCESSED và thông báo Admin để xác nhận kết quả."/>:<Alert style={{marginTop:16}} type="info" message="Đang chờ webhook xác minh thanh toán" description="Giữ backend test và ngrok hoạt động. Không cần thanh toán lại."/>}{error&&<Alert style={{marginTop:16}} type="error" message={error}/>}<p><Link to="/app">Về tổng quan</Link></p></main>
  if(payment?.paid)return <main className={returnStyles.page}><section className={`${returnStyles.card} ${returnStyles.successCard}`}>
    <div className={returnStyles.statusIcon}><CheckCircleOutlined/></div>
    <h1>Thanh toán thành công!</h1><p className={returnStyles.subtitle}>Giao dịch đã được xác minh.</p>
    <div className={returnStyles.amount}>{Number(payment.amountVnd).toLocaleString('vi-VN')}đ</div>
    <p className={returnStyles.conversion}>{payment.amountUsd} USD · PayPal Sandbox</p>
    <dl className={`${returnStyles.details} ${returnStyles.successDetails}`}><div><dt>Phương thức</dt><dd>PayPal</dd></div><div><dt>Trạng thái</dt><dd className={returnStyles.paid}><CheckCircleOutlined/> Đã thanh toán</dd></div></dl>
    <InspectionReviewPanel requestId={payment.requestId} kind={payment.purpose} compact/>
    <Link className={returnStyles.overviewButton} to="/app">Về tổng quan</Link>
    <p className={returnStyles.sandbox}>Giao dịch thử nghiệm, không sử dụng tiền thật.</p>
  </section></main>
  return <main className={returnStyles.page}><section className={returnStyles.card} aria-busy={busy}><div className={returnStyles.statusIcon}>{busy?<LoadingOutlined spin/>:<ClockCircleOutlined/>}</div><h1>{busy?'Đang xác minh thanh toán':params.has('cancelled')?'Bạn đã quay lại từ PayPal':error?'Chưa xác minh được thanh toán':'Chờ xác minh thanh toán'}</h1><p className={returnStyles.subtitle}>{busy?'FixLink đang kiểm tra kết quả giao dịch từ PayPal.':'Chỉ ghi nhận thanh toán sau khi FixLink xác minh giao dịch.'}</p><dl className={returnStyles.details}><div><dt>Phương thức thanh toán</dt><dd>PayPal Sandbox</dd></div>{payment&&<><div><dt>Khoản thanh toán</dt><dd>{payment.purpose==='REPAIR'?'Tiền sửa chữa':'Phí kiểm tra'}</dd></div><div><dt>Số tiền</dt><dd>{Number(payment.amountVnd).toLocaleString('vi-VN')}đ ≈ {payment.amountUsd} USD</dd></div></>}</dl><p className={returnStyles.reminder}>Vui lòng không thực hiện thanh toán thêm lần nữa.</p>{error&&<Alert className={returnStyles.error} type="error" message={error}/>}<Button className={returnStyles.checkButton} type="primary" block icon={<ReloadOutlined/>} loading={busy} onClick={()=>void capture()}>Kiểm tra trạng thái</Button>{payment?.approvalUrl&&<Button className={returnStyles.continueButton} block href={payment.approvalUrl}>Tiếp tục tại PayPal</Button>}<p className={returnStyles.sandbox}>Giao dịch thử nghiệm, không sử dụng tiền thật.</p><Link className={returnStyles.overview} to="/app">Về tổng quan</Link></section></main>
}
