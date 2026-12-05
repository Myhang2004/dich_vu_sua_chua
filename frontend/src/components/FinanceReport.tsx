import {useCallback,useEffect,useRef,useState} from 'react'
import {Alert,Button,Input,Pagination,Spin,Table,Tag} from 'antd'
import {ReloadOutlined,WalletOutlined,ExperimentOutlined,BankOutlined,ProfileOutlined} from '@ant-design/icons'
import {http,apiErrorMessage} from '../api/http'
import type {ApiSuccess} from '../types/api'
import styles from './FinanceReport.module.scss'
import {financePagePlan,financePageRows,FINANCE_PAGE_SIZE} from './finance-pagination'
interface Totals{cash:string;sandbox:string;bank:string;other:string;count:number}
interface Entry{key:string;code:string;title:string;technicianName:string;purpose:string;method:string;amount:string;paidAt:string|null;source:string}
interface Report{totals:Totals;technicians:(Totals&{id:string|null;name:string})[];legacyCount:number;undatedCount:number;items:Entry[];pagination:{page:number;pageSize:number;total:number};scope:string}
const money=(v:string)=>Number(v).toLocaleString('vi-VN',{maximumFractionDigits:2})+'đ'
export function FinanceReport({admin=false}:{admin?:boolean}){
 const [month,setMonth]=useState(''),[page,setPage]=useState(1),[data,setData]=useState<Report>(),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const serverPageSize=useRef(FINANCE_PAGE_SIZE)
 const load=useCallback(async(signal?:AbortSignal)=>{
  setBusy(true);setError('');
  try{
   const fetchPage=async(serverPage:number)=>(await http.get<ApiSuccess<Report>>('/finance',{params:{month:month||undefined,page:serverPage},signal})).data.data
   let plan=financePagePlan(page,serverPageSize.current)
   let next=await fetchPage(plan.serverPage)
   if(signal?.aborted)return
   serverPageSize.current=next.pagination.pageSize
   plan=financePagePlan(page,next.pagination.pageSize)
   // Older running backends return 10/20 rows. Remap pages rather than hiding
   // rows permanently; all transactions must remain reachable after the update.
   if(next.pagination.page!==plan.serverPage)next=await fetchPage(plan.serverPage)
   if(!signal?.aborted)setData({...next,items:financePageRows(next.items,page,next.pagination.pageSize),pagination:{...next.pagination,page,pageSize:FINANCE_PAGE_SIZE}})
  }catch(e){if(!signal?.aborted){setData(undefined);setError(apiErrorMessage(e))}}finally{if(!signal?.aborted)setBusy(false)}
 },[month,page])
 useEffect(()=>{const c=new AbortController();void load(c.signal);return()=>c.abort()},[load])
 const totals=data?.totals
 const warnings=[...(data?.legacyCount?[`Có ${data.legacyCount} khoản trong kỳ dùng số tiền lưu cũ do thiếu chứng từ chi tiết.`]:[]),...(data?.undatedCount?[`Có ${data.undatedCount} khoản không có ngày thanh toán, chỉ hiển thị khi xem tất cả thời gian.`]:[])]
 return <section className={styles.report}>
  <header><div><h1>{admin?'Thống kê tài chính':'Tiền dịch vụ của tôi'}</h1><p>{admin?'Thống kê các khoản thanh toán đã ghi nhận theo phương thức và kỹ thuật viên.':'Thống kê các khoản thanh toán đã ghi nhận từ công việc của bạn.'}</p></div><Button icon={<ReloadOutlined/>} loading={busy} onClick={()=>void load()}>Làm mới</Button></header>
  <div className={styles.filters}><label>Tháng thanh toán<Input aria-label="Tháng thanh toán" type="month" value={month} onChange={e=>{setMonth(e.target.value);setPage(1)}}/></label><Button onClick={()=>{setMonth('');setPage(1)}}>Tất cả thời gian</Button></div>
  {error&&<Alert type="error" showIcon message={error}/>}
  {busy&&!data?<Spin/>:data&&<>
   <div className={`${styles.cards} ${!admin?styles.technicianCards:''}`}>
    <article><WalletOutlined/><span>{admin?'Tiền mặt đã xác nhận thu':'Tiền mặt đã thu'}</span><strong>{money(totals!.cash)}</strong><small>{admin?'KTV đã ghi nhận nhận tiền':'Đã xác nhận'}</small></article>
    <article><ExperimentOutlined/><span>PayPal Sandbox</span><strong>{money(totals!.sandbox)}</strong><small>Thanh toán thử · Không phải tiền thật</small></article>
    <article><BankOutlined/><span>Chuyển khoản cũ</span><strong>{money(totals!.bank)}</strong><small>{admin?'Dữ liệu thanh toán trước đây':'Dữ liệu trước đây'}</small></article>
    <article><ProfileOutlined/><span>Số khoản thanh toán</span><strong>{totals!.count}</strong><small>{admin?'Bao gồm giao dịch Sandbox':'Gồm cả Sandbox'}</small></article>
   </div>
   <p className={styles.note}>Số tiền sau voucher. Tiền sửa chữa đã gồm phí kiểm tra, không cộng thêm lần nữa. Bộ lọc tháng theo giờ Việt Nam.</p>
   {Number(data.totals.other)>0&&<Alert type="info" showIcon message={`Có ${money(data.totals.other)} chưa xác định được phương thức, được thống kê riêng khỏi các phương thức trên.`}/>}
   {warnings.length>0&&<Alert type="warning" showIcon message={warnings.join(' ')}/>}
   {admin&&<section className={styles.tableCard}><h2>Theo kỹ thuật viên</h2><Table rowKey={r=>r.id??'unassigned'} size="small" pagination={false} scroll={{x:650}} dataSource={data.technicians} columns={[{title:'Kỹ thuật viên',dataIndex:'name'},{title:'Số khoản',dataIndex:'count'},{title:'Tiền mặt',dataIndex:'cash',render:money},{title:'PayPal Sandbox',dataIndex:'sandbox',render:money},{title:'Chuyển khoản cũ',dataIndex:'bank',render:money}]}/></section>}
   <section className={styles.tableCard}><div className={styles.tableHeading}><h2>Lịch sử thanh toán</h2></div><Table rowKey="key" loading={busy} size="small" pagination={false} scroll={{x:720}} dataSource={data.items} columns={[
    {title:'Yêu cầu',dataIndex:'title',render:(v:string,r:Entry)=><div><strong>{v}</strong><small className={styles.code}>{r.code}</small></div>},
    ...(admin?[{title:'KTV',dataIndex:'technicianName'}]:[]),
    {title:'Khoản thu',dataIndex:'purpose',render:(v:string)=>v==='INSPECTION'?'Phí kiểm tra':'Sửa chữa'},
    {title:'Phương thức',dataIndex:'method',render:(v:string)=><Tag className={styles.methodTag} data-method={v}>{v==='PAYPAL_SANDBOX'?'PayPal Sandbox':v==='CASH'?'Tiền mặt':v==='BANK_TRANSFER'?'Chuyển khoản cũ':'Chưa rõ'}</Tag>},
    {title:'Số tiền',dataIndex:'amount',render:(v:string)=><strong>{money(v)}</strong>},
    {title:'Thanh toán lúc',dataIndex:'paidAt',render:(v:string|null)=>v?new Date(v).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',year:'numeric'}):'Chưa có ngày'},
   ]}/><div className={styles.pagination}><span>{data.pagination.total} khoản đã thanh toán</span><Pagination current={page} pageSize={data.pagination.pageSize} total={data.pagination.total} showSizeChanger={false} onChange={setPage}/></div></section>
  </>}
 </section>
}
