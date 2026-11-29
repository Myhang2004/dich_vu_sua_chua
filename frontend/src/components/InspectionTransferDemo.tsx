import { Alert, Button, Descriptions, Form, Input, Modal, Popconfirm, QRCode, Radio, Space, Spin, Steps, Tabs, Tag, Timeline } from 'antd'
import { useCallback, useEffect, useRef, useState } from 'react'
import { initialTransferDemo } from '../features/quotation/inspection-transfer-demo'
import type { TransferDemoState } from '../features/quotation/inspection-transfer-demo'
import { getTransferDemo, updateTransferDemo } from '../features/quotation/quotation.api'
import { apiErrorMessage } from '../api/http'
import styles from './InspectionTransferDemo.module.scss'

export function InspectionTransferDemo({amount,requestCode,requestId,inline=false,viewer='customer',onStateChange}:{amount:number;requestCode:string;requestId:string;inline?:boolean;viewer?:'customer'|'admin';onStateChange?:(state:TransferDemoState)=>void}) {
  const [open,setOpen]=useState(false)
  const [method,setMethod]=useState('transfer')
  if(!Number.isFinite(amount)||amount<=0)return null
  if(inline)return <section className={styles.options} aria-label="Phương thức thanh toán phí kiểm tra">
    <h3>Phương thức thanh toán</h3>
    <Radio.Group value={method} onChange={e=>setMethod(e.target.value)} optionType="button" buttonStyle="solid" options={[{value:'cash',label:'Tiền mặt'},{value:'transfer',label:'Chuyển khoản · Mô phỏng'}]}/>
    {method==='cash'?<Alert type="info" showIcon message="Thanh toán tiền mặt trực tiếp cho kỹ thuật viên" description="Kỹ thuật viên xác nhận sau khi thực nhận đủ tiền. Không thu tiền linh kiện hoặc dịch vụ sửa chữa chưa thực hiện."/>:<DemoContent amount={amount} requestCode={requestCode} requestId={requestId} viewer={viewer} onStateChange={onStateChange}/>}
  </section>
  return <><Button onClick={()=>setOpen(true)}>{viewer==='admin'?'Đối chiếu chuyển khoản mô phỏng':'Mô phỏng chuyển khoản'}</Button>
    <Modal open={open} onCancel={()=>setOpen(false)} title="Chuyển khoản phí kiểm tra · Bản mô phỏng" footer={null} width={760} destroyOnHidden>
      {open&&<DemoContent amount={amount} requestCode={requestCode} requestId={requestId} viewer={viewer} onStateChange={onStateChange}/>}
    </Modal></>
}

function DemoContent({amount,requestCode,requestId,viewer,onStateChange}:{amount:number;requestCode:string;requestId:string;viewer:'customer'|'admin';onStateChange?:(state:TransferDemoState)=>void}) {
  const [state,setState]=useState(initialTransferDemo);const [error,setError]=useState('');const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false)
  const [customerNote,setCustomerNote]=useState('');const [reviewNote,setReviewNote]=useState('');const [transaction,setTransaction]=useState('DEMO-TX-001')
  const sequence=useRef({value:0});const working=useRef(false)
  const refresh=useCallback(async()=>{const guard=sequence.current;const current=++guard.value;try{const data=await getTransferDemo(requestId);if(guard.value===current){setState(data);setError('');onStateChange?.(data)}}catch(e){if(guard.value===current)setError(apiErrorMessage(e))}finally{if(guard.value===current)setLoading(false)}},[requestId,onStateChange])
  useEffect(()=>{const guard=sequence.current;const first=window.setTimeout(()=>void refresh(),0);const timer=window.setInterval(()=>{if(!working.current)void refresh()},15000);return()=>{window.clearTimeout(first);window.clearInterval(timer);guard.value++}},[refresh])
  const act=async(action:'REPORT'|'REJECT'|'CONFIRM'|'RESET')=>{
    if(working.current)return;working.current=true;sequence.current.value++;setBusy(true);setError('')
    try{const next=await updateTransferDemo(requestId,action,action==='REPORT'?customerNote:action==='RESET'?undefined:reviewNote,action==='CONFIRM'?transaction:undefined);setState(next);onStateChange?.(next);setReviewNote('')}
    catch(e){setError(apiErrorMessage(e))}finally{working.current=false;setBusy(false)}
  }
  const reference='DEMO '+requestCode;const money=amount.toLocaleString('vi-VN')+'đ';const pending=state.status==='PENDING';const done=state.status==='CONFIRMED'
  const labels={READY:'Chưa chuyển thử',PENDING:'Chờ Admin xác nhận thử',REJECTED:'Chưa tìm thấy giao dịch thử',CONFIRMED:'Đã xác nhận thử'}
  const customer=<div className={styles.content}>
    <div className={styles.summary}><span>Phí kiểm tra cần thanh toán</span><strong>{money}</strong><Tag color={done?'success':pending?'processing':'default'}>{labels[state.status]}</Tag></div>
    {done?<Alert showIcon type="success" message="Mô phỏng hoàn tất · Không sửa chữa" description={'Admin đã xác nhận thử khoản '+money+'. Yêu cầu và tiền thật không bị thay đổi.'}/>:<>
      <div className={styles.bankDetails}><div className={styles.qr}>
        <QRCode value={'FIXLINK DEMO ONLY - NOT A BANK PAYMENT - '+requestCode} size={168}/><b>QR minh họa</b><span>Không dùng để chuyển tiền</span>
      </div><Descriptions column={1} size="small"><Descriptions.Item label="Ngân hàng">MB Bank · minh họa</Descriptions.Item><Descriptions.Item label="Người nhận">TÀI KHOẢN HỆ THỐNG MẪU</Descriptions.Item><Descriptions.Item label="Số tài khoản">Chưa sử dụng tài khoản thật</Descriptions.Item><Descriptions.Item label="Số tiền">{money}</Descriptions.Item><Descriptions.Item label="Nội dung">{reference}</Descriptions.Item></Descriptions></div>
      {pending?<Alert type="info" showIcon message="Bạn đã báo chuyển thử — đang chờ Admin" description="Bấm báo chuyển không tự xác nhận thanh toán. Admin sẽ kiểm tra và xác nhận hoặc yêu cầu kiểm tra lại."/>:<>
        {state.status==='REJECTED'&&<Alert type="warning" showIcon message="Vui lòng kiểm tra lại giao dịch thử" description={state.reviewNote}/>}
        <Form layout="vertical"><Form.Item label="Ghi chú chuyển khoản thử (không bắt buộc)"><Input.TextArea rows={2} maxLength={500} value={customerNote} onChange={e=>setCustomerNote(e.target.value)} placeholder="Ví dụ: Đã chuyển thử đúng số tiền và nội dung"/></Form.Item></Form>
        <Button type="primary" loading={busy} disabled={Boolean(error)} onClick={()=>void act('REPORT')}>{state.status==='REJECTED'?'Báo chuyển thử lại':'Tôi đã chuyển khoản thử'}</Button>
      </>}
    </>}
    {pending&&<p>Admin mở cùng yêu cầu trên tài khoản quản trị để đối chiếu. Kết quả sẽ tự cập nhật tại đây.</p>}
  </div>
  const admin=<div className={styles.content}>
    <Descriptions column={1} size="small"><Descriptions.Item label="Yêu cầu">{requestCode}</Descriptions.Item><Descriptions.Item label="Số tiền cần đối chiếu">{money}</Descriptions.Item><Descriptions.Item label="Nội dung mẫu">{reference}</Descriptions.Item><Descriptions.Item label="Trạng thái"><Tag color={done?'success':pending?'processing':'default'}>{labels[state.status]}</Tag></Descriptions.Item><Descriptions.Item label="Khách ghi chú">{state.customerNote||'Chưa có'}</Descriptions.Item></Descriptions>
    {pending?<>
      <Alert type="info" showIcon message="Bước đối chiếu của Admin (mô phỏng)" description="Chọn xác nhận thử nếu khớp giao dịch; hoặc nhập lý do chưa xác nhận để khách kiểm tra lại."/>
      <Form layout="vertical"><Form.Item label="Mã giao dịch mẫu"><Input maxLength={100} value={transaction} onChange={e=>setTransaction(e.target.value)}/></Form.Item><Form.Item label="Ghi chú đối chiếu / lý do chưa xác nhận" required><Input.TextArea rows={2} maxLength={500} value={reviewNote} onChange={e=>setReviewNote(e.target.value)} placeholder="Ít nhất 5 ký tự. Ví dụ: Đã khớp số tiền và nội dung mẫu"/></Form.Item></Form>
      <Space wrap><Button disabled={busy||Boolean(error)||reviewNote.trim().length<5} onClick={()=>void act('REJECT')}>Chưa nhận được tiền thử</Button><Button type="primary" loading={busy} disabled={Boolean(error)||reviewNote.trim().length<5||transaction.trim().length<5} onClick={()=>void act('CONFIRM')}>Xác nhận đã nhận tiền thử</Button></Space>
    </>:<Alert type={done?'success':'warning'} showIcon message={done?'Đã xác nhận trong mô phỏng':'Chưa có giao dịch thử đang chờ duyệt'} description={done?state.transaction+' · '+state.reviewNote:'Khách cần mở cùng yêu cầu và bấm báo chuyển khoản thử.'}/>}
  </div>
  return <div className={styles.demo}>
    <Alert type="warning" showIcon message="MÔ PHỎNG — KHÔNG CHUYỂN TIỀN THẬT" description="Mô phỏng được lưu theo yêu cầu và đồng bộ giữa khách hàng với Admin. Thanh toán thật giữ nguyên."/>
    {error&&<Alert type="error" showIcon message={error} action={<Button size="small" onClick={()=>void refresh()}>Tải lại</Button>}/>}
    {loading?<Spin/>:<>
    <Steps size="small" current={done?2:pending||state.status==='REJECTED'?1:0} items={[{title:'Chuyển thử'},{title:'Admin đối chiếu'},{title:'Hoàn tất thử'}]}/>
    <Tabs activeKey={viewer} items={viewer==='admin'?[{key:'admin',label:'Admin xác nhận',children:admin}]:[{key:'customer',label:'Khách hàng',children:customer}]}/>
    <Space wrap><Button disabled={busy} onClick={()=>void refresh()}>Cập nhật mô phỏng</Button>{viewer==='admin'&&state.status!=='READY'&&<Popconfirm title="Đặt lại dữ liệu mô phỏng của yêu cầu này?" description="Không thay đổi thanh toán thật." onConfirm={()=>act('RESET')} okText="Đặt lại" cancelText="Giữ lại"><Button disabled={busy}>Đặt lại mô phỏng</Button></Popconfirm>}</Space>
    {state.events.length>0&&<section aria-live="polite"><h3>Lịch sử mô phỏng</h3><Timeline items={state.events.map(event=>({children:<span>{new Date(event.at).toLocaleString('vi-VN')} · {event.label}</span>}))}/></section>}
    </>}
  </div>
}
