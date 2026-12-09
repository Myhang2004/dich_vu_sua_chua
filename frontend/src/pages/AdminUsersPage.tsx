import {CustomerAvatar} from '../components/CustomerAvatar'
import { EyeOutlined, LockOutlined, ReloadOutlined, SearchOutlined, TeamOutlined, UnlockOutlined, UserSwitchOutlined } from '@ant-design/icons'
import { App, Button, Empty, Input, Pagination, Select, Spin, Tag } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminLayout } from '../components/AdminLayout'
import { apiErrorMessage } from '../api/http'
import { listAdminCustomers, updateCustomerAccountStatus, type AdminCustomer, type CustomerAccountStatus } from '../features/admin/admin.api'
import styles from './AdminUsersPage.module.scss'

const accountMeta:Record<CustomerAccountStatus,{label:string;color:string}>={ACTIVE:{label:'Đang hoạt động',color:'success'},BLOCKED:{label:'Tạm khóa',color:'error'},INACTIVE:{label:'Ngừng hoạt động',color:'default'}}

export function AdminUsersPage(){
 const{message,modal}=App.useApp();const[items,setItems]=useState<AdminCustomer[]>([]);const[loading,setLoading]=useState(true);const[workingId,setWorkingId]=useState<string>();const[input,setInput]=useState('');const[search,setSearch]=useState('');const[status,setStatus]=useState<CustomerAccountStatus>();const[page,setPage]=useState(1);const[total,setTotal]=useState(0);const pageSize=10
 const [counts,setCounts]=useState<{all:number;active:number;blocked:number}>()
 const loadStatistics=useCallback(async()=>{try{const [all,active,blocked]=await Promise.all([listAdminCustomers({page:1,pageSize:1}),listAdminCustomers({status:'ACTIVE',page:1,pageSize:1}),listAdminCustomers({status:'BLOCKED',page:1,pageSize:1})]);setCounts({all:all.pagination.total,active:active.pagination.total,blocked:blocked.pagination.total})}catch{setCounts(undefined)}},[])
 useEffect(()=>{void loadStatistics()},[loadStatistics])
 const load=useCallback(async()=>{setLoading(true);try{const result=await listAdminCustomers({search:search||undefined,status,page,pageSize});setItems(result.items);setTotal(result.pagination.total)}catch(error){message.error(apiErrorMessage(error))}finally{setLoading(false)}},[message,page,search,status]);useEffect(()=>{void load()},[load])
 const submitSearch=()=>{setPage(1);setSearch(input.trim())}
 const toggle=(customer:AdminCustomer,next:'ACTIVE'|'BLOCKED')=>modal.confirm({title:next==='BLOCKED'?'Tạm khóa tài khoản khách hàng?':'Mở lại tài khoản khách hàng?',content:next==='BLOCKED'?`${customer.fullName} sẽ bị đăng xuất và không thể tạo yêu cầu mới.`:`${customer.fullName} có thể đăng nhập và sử dụng hệ thống trở lại.`,okText:next==='BLOCKED'?'Tạm khóa':'Mở lại',cancelText:'Hủy',okButtonProps:{danger:next==='BLOCKED'},async onOk(){setWorkingId(customer.id);try{await updateCustomerAccountStatus(customer.id,next);message.success(next==='BLOCKED'?'Đã tạm khóa tài khoản':'Đã mở lại tài khoản');await load();await loadStatistics()}catch(error){message.error(apiErrorMessage(error));throw error}finally{setWorkingId(undefined)}}})
 return <AdminLayout active="users">
  <div className={styles.intro}><h1>Quản lý người dùng</h1><p>Quản lý tài khoản khách hàng trên FixLink.</p></div>
  <section className={styles.stats} aria-label="Thống kê khách hàng">
   <article><span className={styles.blue}><TeamOutlined/></span><div><strong>{counts?.all??'—'}</strong><p>Tổng khách hàng</p></div></article>
   <article><span className={styles.green}><UserSwitchOutlined/></span><div><strong>{counts?.active??'—'}</strong><p>Đang hoạt động</p></div></article>
   <article><span className={styles.red}><LockOutlined/></span><div><strong>{counts?.blocked??'—'}</strong><p>Đã khóa</p></div></article>
  </section>
  <section className={styles.card} aria-labelledby="admin-customer-list-title">
   <div className={styles.heading}><h2 id="admin-customer-list-title">Danh sách khách hàng</h2><Button icon={<ReloadOutlined/>} onClick={()=>{void load();void loadStatistics()}}>Làm mới</Button></div>
   <div className={styles.filters}><Input aria-label="Tìm khách hàng theo tên, email hoặc số điện thoại" value={input} onChange={(event)=>{setInput(event.target.value);if(!event.target.value){setPage(1);setSearch('')}}} onPressEnter={submitSearch} prefix={<SearchOutlined/>} suffix={<Button type="text" size="small" onClick={submitSearch} aria-label="Tìm kiếm">Tìm kiếm</Button>} allowClear placeholder="Tìm tên, email hoặc số điện thoại..."/><Select aria-label="Lọc trạng thái khách hàng" allowClear placeholder="Tất cả trạng thái" value={status} onChange={(value)=>{setPage(1);setStatus(value)}} options={Object.entries(accountMeta).map(([value,meta])=>({value,label:meta.label}))}/></div>
   {loading?<div className={styles.loading}><Spin size="large"/></div>:items.length===0?<div className={styles.empty}><Empty description="Không tìm thấy khách hàng"/></div>:<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">Khách hàng</th><th scope="col">Yêu cầu</th><th scope="col">Ngày tham gia</th><th scope="col">Trạng thái</th><th scope="col"><span className={styles.srOnly}>Thao tác</span></th></tr></thead><tbody>{items.map(customer=>{const meta=accountMeta[customer.status];return <tr key={customer.id}>
    <td><Link className={styles.person} to={'/admin/users/'+customer.id} title={customer.lastLoginAt?'Đăng nhập gần nhất: '+new Date(customer.lastLoginAt).toLocaleString('vi-VN'):'Chưa đăng nhập'}><CustomerAvatar avatarUrl={customer.avatarUrl} name={customer.fullName} size={44}/><span className={styles.identity}><strong>{customer.fullName}</strong><small title={customer.email}>{customer.email}</small></span></Link></td>
    <td><span className={styles.requests}>{customer._count.serviceRequests}</span></td><td><time dateTime={customer.createdAt}>{new Date(customer.createdAt).toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric'})}</time></td>
    <td><Tag color={meta.color} className={styles.status}>{meta.label}</Tag></td><td><div className={styles.actions}><Link to={'/admin/users/'+customer.id} aria-label={'Xem chi tiết '+customer.fullName} title="Xem chi tiết"><EyeOutlined/></Link>{customer.status==='ACTIVE'?<Button type="text" danger icon={<LockOutlined/>} aria-label={'Khóa tài khoản '+customer.fullName} title="Khóa tài khoản" loading={workingId===customer.id} onClick={()=>toggle(customer,'BLOCKED')}/>:customer.status==='BLOCKED'?<Button type="text" className={styles.unlock} icon={<UnlockOutlined/>} aria-label={'Mở khóa tài khoản '+customer.fullName} title="Mở khóa tài khoản" loading={workingId===customer.id} onClick={()=>toggle(customer,'ACTIVE')}/>:null}</div></td>
   </tr>})}</tbody></table></div>}
   <footer className={styles.footer}><span>Hiển thị {items.length} / {total} khách hàng{search||status?' phù hợp':''}</span>{total>pageSize&&<Pagination size="small" current={page} pageSize={pageSize} total={total} showSizeChanger={false} onChange={setPage}/>}</footer>
  </section>
 </AdminLayout>
}
