import {Alert,App,Button,Checkbox,Input,Modal,Space,Spin,Tag} from 'antd'
import {useCallback,useEffect,useRef,useState} from 'react'
import {http,apiErrorMessage} from '../api/http'
import type {ApiSuccess} from '../types/api'
import {InspectionBankTransfer} from './InspectionBankTransfer'
import {VoucherCheckout} from './VoucherCheckout'
export interface RepairPaymentState{status:string;repairPaymentStatus:'UNPAID'|'PAID'|'NOT_REQUIRED'|null;repairAmountDue:string|null;repairPaymentMethod:string|null;repairPaidAt:string|null;repairReceiptNote:string|null;bankTransfer:{status:string}|null}
export function RepairPaymentDialog({requestId}:{requestId:string}){
 const [open,setOpen]=useState(false)
 return <><Button type="primary" onClick={()=>setOpen(true)}>Thanh toán sửa chữa / Biên nhận</Button><Modal open={open} title="Thanh toán sửa chữa" onCancel={()=>setOpen(false)} footer={null} width={650} destroyOnHidden>{open&&<RepairPaymentPanel requestId={requestId} viewer="technician"/>}</Modal></>
}
export function RepairPaymentPanel({requestId,viewer='customer',onChange,compact=false}:{requestId:string;viewer?:'customer'|'technician'|'admin';onChange?:(state:RepairPaymentState)=>void;compact?:boolean}){
 const {message,modal}=App.useApp();const [data,setData]=useState<RepairPaymentState>();const [error,setError]=useState(''),[busy,setBusy]=useState(false),[note,setNote]=useState(''),[checked,setChecked]=useState(false)
 const sequence=useRef(0),working=useRef(false),callback=useRef(onChange)
 useEffect(()=>{callback.current=onChange},[onChange])
 const accept=useCallback((next:RepairPaymentState)=>{setData(next);callback.current?.(next)},[])
 const load=useCallback(async()=>{if(working.current)return;const version=++sequence.current;try{const r=await http.get<ApiSuccess<RepairPaymentState>>(`/service-requests/${requestId}/completion/payment`);if(version===sequence.current){accept(r.data.data);setError('')}}catch(e){if(version===sequence.current)setError(apiErrorMessage(e))}},[requestId,accept])
 useEffect(()=>{const first=window.setTimeout(()=>void load(),0);const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load()},15000);return()=>{sequence.current++;window.clearTimeout(first);window.clearInterval(timer)}},[load])
 const collect=async()=>{if(working.current)return;working.current=true;++sequence.current;setBusy(true);setError('');try{const r=await http.post<ApiSuccess<RepairPaymentState>>(`/service-requests/${requestId}/completion/payment`,{action:'CASH',note,confirmed:true});accept(r.data.data);setChecked(false);message.success('Đã ghi nhận thanh toán tiền mặt.')}catch(e){setError(apiErrorMessage(e))}finally{working.current=false;setBusy(false)}}
 if(!data)return <section style={{marginTop:18}}>{error?<Alert type="error" message={error} action={<Button onClick={()=>void load()}>Thử lại</Button>}/>:<Spin/>}</section>
 const paid=data.repairPaymentStatus==='PAID',free=data.repairPaymentStatus==='NOT_REQUIRED',pending=data.bankTransfer?.status==='PENDING'
 return <section style={compact?{marginTop:12}:{marginTop:20,padding:18,border:'1px solid #dce8e3',borderRadius:12,background:'#fbfdfc'}}>
   {!compact&&<><Space wrap style={{display:'flex',justifyContent:'space-between'}}><h3 style={{margin:0}}>Thanh toán sửa chữa</h3><Tag color={paid||free?'success':pending?'processing':'orange'}>{paid?'Đã thanh toán':free?'Không cần thanh toán':pending?'Chờ đối chiếu':'Chưa thanh toán'}</Tag></Space>
   <p>Số tiền theo báo giá đã chấp nhận: <strong>{Number(data.repairAmountDue??0).toLocaleString('vi-VN')}đ</strong></p><p style={{color:'#72847e',fontSize:13}}>Đã bao gồm các hạng mục trong báo giá và phí kiểm tra, không cộng phí kiểm tra lần nữa.</p></>}
   {error&&<Alert type="error" message={error}/>}
   {viewer!=='customer'&&<VoucherCheckout requestId={requestId} readOnly/>}
   {paid||free?<Alert style={{marginTop:12}} type="success" showIcon message={free?'Không có khoản cần thu':'Đã ghi nhận thanh toán'} description={paid?`${data.repairPaymentMethod==='PAYPAL_SANDBOX'?'PayPal Sandbox (thử nghiệm)':data.repairPaymentMethod==='BANK_TRANSFER'?'Chuyển khoản':'Tiền mặt'} · ${data.repairPaidAt?new Date(data.repairPaidAt).toLocaleString('vi-VN'):''} · ${data.repairReceiptNote??''}`:undefined}/>:data.repairPaymentStatus!=='UNPAID'?<Alert type="warning" message="Chưa xác định khoản phải thu. Vui lòng liên hệ Admin kiểm tra báo giá đã duyệt."/>:<>
    {viewer==='customer'&&<InspectionBankTransfer compact={compact} paypalRepair requestId={requestId} onPaid={()=>void load()}/>}
    {viewer==='admin'&&<InspectionBankTransfer viewer="admin" requestId={requestId} onPaid={()=>void load()}/>}
    {viewer==='technician'&&<><p>{pending?'Đang chờ Admin đối chiếu chuyển khoản. Không thu thêm tiền mặt.':'Nhập biên nhận sau khi nhận đủ tiền.'}</p><Input.TextArea rows={2} maxLength={500} placeholder="Biên nhận tiền mặt (ít nhất 5 ký tự)" value={note} onChange={e=>setNote(e.target.value)}/><Checkbox checked={checked} onChange={e=>setChecked(e.target.checked)}>Tôi đã thực nhận đủ tiền mặt</Checkbox><Button style={{marginTop:10,display:'block'}} type="primary" disabled={pending||!checked||note.trim().length<5||Boolean(error)} loading={busy} onClick={()=>modal.confirm({title:'Xác nhận đã thực nhận đủ tiền mặt?',content:'Chỉ xác nhận sau khi nhận đủ tiền từ khách. Không thu lại khoản đã chuyển khoản.',okText:'Xác nhận đã thu tiền',cancelText:'Quay lại',onOk:collect})}>Xác nhận đã thu tiền mặt</Button></>}
   </>}
   <Button style={{marginTop:12}} disabled={busy} onClick={()=>void load()}>Cập nhật thanh toán</Button>
 </section>
}
