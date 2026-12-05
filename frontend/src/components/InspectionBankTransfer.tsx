import {PaypalInspectionPanel,usePaypalInspectionPreview} from './PaypalInspectionPanel'
import {VoucherCheckout} from './VoucherCheckout'
import {Alert,App,Button,Card,Checkbox,Descriptions,Form,Input,InputNumber,Modal,Radio,Space,Spin,Typography} from 'antd'
import {useCallback,useEffect,useRef,useState} from 'react'
import {getBankTransfer,actBankTransfer,pendingBankTransfers,type BankState,type PendingBankTransfer} from '../features/quotation/inspection-bank.api'
import {apiErrorMessage} from '../api/http'
import styles from './InspectionBankTransfer.module.scss'
import {BankOutlined,CheckCircleOutlined,CreditCardOutlined} from '@ant-design/icons'

export function InspectionBankTransfer({requestId,viewer='customer',onPaid,onStateChange,paypalInspection=false,paypalRepair=false,compact=false}:{compact?:boolean;paypalInspection?:boolean;paypalRepair?:boolean;requestId:string;viewer?:'customer'|'admin';onPaid?:()=>void;onStateChange?:(state:BankState)=>void}){
  const [open,setOpen]=useState(false)
  if(viewer==='admin')return <><Button onClick={()=>setOpen(true)}>Đối chiếu chuyển khoản</Button><Modal title="Đối chiếu chuyển khoản" open={open} onCancel={()=>setOpen(false)} footer={null} width={680} destroyOnHidden>{open&&<BankContent compact={compact} requestId={requestId} viewer={viewer} onPaid={onPaid} onStateChange={onStateChange}/>}</Modal></>
  return <BankContent compact={compact} paypalInspection={paypalInspection} paypalRepair={paypalRepair} requestId={requestId} viewer={viewer} onPaid={onPaid} onStateChange={onStateChange}/>
}
function BankContent({requestId,viewer,onPaid,onStateChange,paypalInspection=false,paypalRepair=false,compact=false}:{compact?:boolean;paypalInspection?:boolean;paypalRepair?:boolean;requestId:string;viewer:'customer'|'admin';onPaid?:()=>void;onStateChange?:(state:BankState)=>void}){
  const {message,modal}=App.useApp();const [state,setState]=useState<BankState>();const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [method,setMethod]=useState(paypalInspection||paypalRepair?'paypal':'cash');const [note,setNote]=useState('');const [transactionId,setTransactionId]=useState('');const [received,setReceived]=useState<number|null>(null);const [confirmed,setConfirmed]=useState(false)
  const [checkoutRevision,setCheckoutRevision]=useState(0)
  const paypal=usePaypalInspectionPreview(requestId,(paypalInspection||paypalRepair)&&viewer==='customer',checkoutRevision,paypalRepair?'REPAIR':'INSPECTION')
  const working=useRef(false),sequence=useRef(0),notified=useRef(false),callback=useRef(onPaid),reviewKey=useRef('')
  const changeCallback=useRef(onStateChange)
  useEffect(()=>{callback.current=onPaid;changeCallback.current=onStateChange},[onPaid,onStateChange])
  const accept=useCallback((next:BankState)=>{const key=`${next.transfer?.reportVersion}:${next.transfer?.status}`;if(viewer==='admin'&&reviewKey.current!==key){setConfirmed(false);setTransactionId('');setReceived(null);setNote('')}reviewKey.current=key;setState(next);changeCallback.current?.(next);if(next.paymentStatus==='PAID'&&!notified.current){notified.current=true;callback.current?.()}},[viewer])
  const refresh=useCallback(async()=>{if(working.current)return;const version=++sequence.current;try{let next=await getBankTransfer(requestId);if(version!==sequence.current)return;if(version===sequence.current){accept(next);if(!paypalInspection&&!paypalRepair&&!next.configured&&!next.transfer)setMethod('cash');setError('')}}catch(e){if(version===sequence.current)setError(apiErrorMessage(e))}},[requestId,accept,viewer,paypalInspection,paypalRepair])
  useEffect(()=>{const first=window.setTimeout(()=>void refresh(),0);const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh()},15000);return()=>{++sequence.current;window.clearTimeout(first);window.clearInterval(timer)}},[refresh])
  const act=async(body:Record<string,unknown>)=>{if(working.current)return;working.current=true;++sequence.current;setBusy(true);setError('');try{const next=await actBankTransfer(requestId,body);accept(next);if(body.action==='CONFIRM')message.success('Đã ghi nhận thanh toán.')}catch(e){setError(apiErrorMessage(e))}finally{working.current=false;setBusy(false)}}
  if(!state)return error?<Alert type="error" message={error} action={<Button onClick={()=>void refresh()}>Thử lại</Button>}/>:<Spin/>
  const row=state.transfer,pending=row?.status==='PENDING',paid=state.paymentStatus==='PAID',money=(amount:string)=>Number(amount).toLocaleString('vi-VN')+'đ'
  const paypalHeld=Boolean(paypal?.transaction&&!['FAILED','CANCELLED','EXPIRED','COMPLETED'].includes(paypal.transaction.status))
  // Existing pending transfers must still be reviewed before another payment is allowed.
  const selectedMethod=pending?'bank':paypalHeld?'paypal':method==='paypal'&&!paypal?.enabled?'cash':method
  const confirm=()=>modal.confirm({title:'Xác nhận đã nhận đủ tiền vào tài khoản hệ thống?',content:'Chỉ xác nhận sau khi kiểm tra giao dịch thực tế trong ngân hàng. Khoản thanh toán sẽ được ghi nhận và không thu thêm tiền mặt.',okText:'Xác nhận đã nhận tiền',cancelText:'Kiểm tra lại',onOk:()=>act({action:'CONFIRM',reportVersion:row?.reportVersion,note,transactionId,receivedAmount:received,confirmed:true})})
  return <section className={compact?styles.compactPayment:styles.payment}>
    {viewer==='customer'&&<VoucherCheckout amountLabel={paypalInspection?'Phí kiểm tra':'Chi phí dịch vụ'} compact={compact} fallbackAmount={state.amount??undefined} requestId={requestId} onChange={()=>{setCheckoutRevision(n=>n+1);void refresh()}}/>}
    {error&&<Alert type="error" showIcon message={error} action={<Button size="small" onClick={()=>void refresh()}>Tải lại</Button>}/>}
    {paid?<Alert type="success" showIcon message="Đã thanh toán" description={state.method==='PAYPAL_SANDBOX'?'Đã thanh toán PayPal Sandbox (không phải tiền thật).':state.method==='BANK_TRANSFER'?`Admin đã đối chiếu và xác nhận chuyển khoản. ${row?.transactionId??''}`:'Đã thanh toán tiền mặt.'}/>:<>
      {viewer==='customer'&&!pending&&<><h3>Phương thức thanh toán</h3><Radio.Group className={styles.methods} value={selectedMethod} disabled={busy} onChange={e=>setMethod(e.target.value)} options={[...(paypal?.enabled?[{value:'paypal',label:compact?<span className={styles.methodContent}><span><CreditCardOutlined/>{selectedMethod==='paypal'&&<CheckCircleOutlined/>}</span><strong>PayPal Sandbox</strong><small>Thanh toán thử trực tuyến</small></span>:'PayPal Sandbox · Thử nghiệm'}]:[]),{value:'cash',label:compact?<span className={styles.methodContent}><span><BankOutlined/>{selectedMethod==='cash'&&<CheckCircleOutlined/>}</span><strong>Tiền mặt</strong><small>Thanh toán cho KTV</small></span>:'Tiền mặt cho KTV',disabled:paypalHeld}]} optionType="button" buttonStyle="solid"/></>}
      {viewer==='customer'&&selectedMethod==='paypal'&&paypal?.enabled?<PaypalInspectionPanel compact={compact} requestId={requestId} preview={paypal}/>:viewer==='customer'&&selectedMethod==='cash'?<Alert style={{marginTop:14}} type="info" showIcon message="Thanh toán trực tiếp cho kỹ thuật viên" description="Kỹ thuật viên chỉ xác nhận sau khi thực nhận đủ số tiền cần thanh toán."/>:row?<>
        <div className={styles.bankInfo}>
          <div className={styles.bankDetails}><h4>{pending?'Thông tin khoản chuyển chờ đối chiếu':'Chuyển vào tài khoản hệ thống'}</h4><Descriptions column={1} size="small" layout="vertical"><Descriptions.Item label="Ngân hàng nhận">{row.bankName}</Descriptions.Item><Descriptions.Item label="Người thụ hưởng">{row.accountName}</Descriptions.Item><Descriptions.Item label="Số tài khoản"><Typography.Text copyable>{row.accountNumber}</Typography.Text></Descriptions.Item><Descriptions.Item label="Số tiền cần chuyển"><Typography.Text strong copyable={{text:row.amount}}>{money(row.amount)}</Typography.Text></Descriptions.Item><Descriptions.Item label="Nội dung chuyển khoản"><Typography.Text strong copyable>{row.reference}</Typography.Text></Descriptions.Item>{row.customerNote&&<Descriptions.Item label="Khách ghi chú">{row.customerNote}</Descriptions.Item>}</Descriptions></div>
        </div>
        {viewer==='customer'?<Alert type="info" showIcon message="Đã báo chuyển khoản — chờ Admin đối chiếu" description="Chưa ghi nhận đã thanh toán. Không chuyển thêm hoặc thanh toán bằng phương thức khác trong lúc chờ."/>:pending?<>
          <Alert type="info" showIcon message="Đối chiếu giao dịch thực tế trước khi xác nhận" description="Kiểm tra tài khoản nhận, số tiền, nội dung và mã giao dịch. Ảnh chụp hoặc lời báo của khách chưa phải xác nhận nhận tiền."/>
          <Form layout="vertical" style={{marginTop:14}}><Form.Item label="Mã giao dịch ngân hàng" required><Input maxLength={100} value={transactionId} onChange={e=>setTransactionId(e.target.value)}/></Form.Item><Form.Item label="Số tiền thực nhận (đ)" required><InputNumber style={{width:'100%'}} min={1} precision={0} value={received} onChange={setReceived}/></Form.Item><Form.Item label="Ghi chú đối chiếu / lý do chưa xác nhận" required><Input.TextArea rows={2} maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></Form.Item></Form>
          <Checkbox checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}>Tôi đã kiểm tra giao dịch thực tế và nhận đủ tiền.</Checkbox><Space wrap style={{marginTop:14}}><Button disabled={busy||note.trim().length<5} onClick={()=>void act({action:'REJECT',reportVersion:row.reportVersion,note})}>Chưa xác nhận / yêu cầu kiểm tra lại</Button><Button type="primary" loading={busy} disabled={Boolean(error)||!confirmed||transactionId.trim().length<5||note.trim().length<5||received!==Number(row.amount)} onClick={confirm}>Xác nhận đã nhận đủ tiền</Button></Space>
        </>:<Alert type="info" message={row.status==='REJECTED'?'Đã yêu cầu khách kiểm tra lại giao dịch':'Khách chưa báo chuyển khoản'} description={row.reviewNote}/>}
      </>:<Alert style={{marginTop:14}} type="info" message="Chưa có khoản chuyển khoản để đối chiếu"/>}
    </>}
    {compact&&viewer==='customer'&&!paid&&selectedMethod==='cash'&&<Button className={styles.cashRefresh} block type="primary" disabled={busy} onClick={()=>void refresh()}>Kiểm tra xác nhận thu tiền từ KTV</Button>}
    {!(viewer==='customer'&&(paypalInspection||paypalRepair))&&<Button style={{marginTop:14}} disabled={busy} onClick={()=>void refresh()}>Cập nhật thanh toán</Button>}
  </section>
}

export function InspectionBankQueue(){
  const [items,setItems]=useState<PendingBankTransfer[]>([]),[error,setError]=useState('')
  const load=useCallback(async()=>{try{setItems(await pendingBankTransfers());setError('')}catch(e){setError(apiErrorMessage(e))}},[])
  useEffect(()=>{const refresh=()=>{if(document.visibilityState==='visible')void load()};const first=window.setTimeout(()=>void load(),0);const timer=window.setInterval(refresh,30000);window.addEventListener('focus',refresh);return()=>{window.clearTimeout(first);window.clearInterval(timer);window.removeEventListener('focus',refresh)}},[load])
  if(!items.length&&!error)return null
  return <Card size="small" title={`Chuyển khoản chờ đối chiếu (${items.length})`} extra={<Button size="small" onClick={()=>void load()}>Làm mới</Button>} style={{margin:'16px 0'}}>{error?<Alert type="error" message={error}/>:items.length?items.map(item=><div key={item.serviceRequestId} style={{padding:'10px 0'}}><Space wrap><b>{item.serviceRequest.code}</b><span>{Number(item.amount).toLocaleString('vi-VN')}đ</span><Button href={'/admin/requests/'+item.serviceRequestId}>Đối chiếu</Button></Space></div>):<span style={{color:'#72847e'}}>Không có khoản chuyển chờ đối chiếu.</span>}</Card>
}
