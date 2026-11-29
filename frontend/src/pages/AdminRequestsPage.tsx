import {ClockCircleOutlined,EyeOutlined,FileSearchOutlined,ReloadOutlined,SearchOutlined} from '@ant-design/icons'
import {App,Button,Empty,Input,Pagination,Select,Spin,Tag} from 'antd'
import {useCallback,useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {AdminLayout} from '../components/AdminLayout'
import {assignmentMeta} from '../features/assignment/assignment.api'
import {inspectionDemoMeta} from '../features/quotation/inspection-transfer-demo'
import {apiErrorMessage} from '../api/http'
import {getAdminCatalog,getAdminDashboard,listAdminRequests,type AdminDeviceType,type AdminRequestListItem,type AdminRequestStatus} from '../features/admin/admin.api'
import {requestStatusMeta} from './admin-request-meta'
import styles from './AdminRequestsPage.module.scss'

export function AdminRequestsPage(){
  const {message}=App.useApp()
  const [items,setItems]=useState<AdminRequestListItem[]>([]),[devices,setDevices]=useState<AdminDeviceType[]>([])
  const [loading,setLoading]=useState(true),[input,setInput]=useState(''),[search,setSearch]=useState('')
  const [status,setStatus]=useState<AdminRequestStatus>(),[deviceTypeId,setDeviceTypeId]=useState<string>()
  const [page,setPage]=useState(1),[total,setTotal]=useState(0),[activeCount,setActiveCount]=useState<number>()
  const pageSize=10
  const load=useCallback(async()=>{setLoading(true);try{const result=await listAdminRequests({search:search||undefined,status,deviceTypeId,page,pageSize});setItems(result.items);setTotal(result.pagination.total)}catch(error){message.error(apiErrorMessage(error))}finally{setLoading(false)}},[deviceTypeId,message,page,search,status])
  const loadStatistics=useCallback(async()=>{try{const result=await getAdminDashboard();setActiveCount(result.statistics.activeRequests)}catch{setActiveCount(undefined)}},[])
  useEffect(()=>{void getAdminCatalog().then(setDevices).catch(()=>undefined);void loadStatistics()},[loadStatistics])
  useEffect(()=>{void load()},[load])
  useEffect(()=>{const refresh=()=>void load();window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh)},[load])
  const submit=()=>{setPage(1);setSearch(input.trim())}
  const filtered=Boolean(search||status||deviceTypeId)
  return <AdminLayout active="requests">
    <div className={styles.intro}><h1>Quản lý yêu cầu</h1><p>Theo dõi và quản lý các yêu cầu sửa chữa.</p></div>
    <section className={styles.stats} aria-label="Thống kê yêu cầu">
      <article><span className={styles.green}><FileSearchOutlined/></span><div><strong>{total}</strong><p>{filtered?'Kết quả phù hợp':'Tổng yêu cầu'}</p></div></article>
      <article><span className={styles.amber}><ClockCircleOutlined/></span><div><strong>{activeCount??'—'}</strong><p>Đang hoạt động</p></div></article>
    </section>
    <section className={styles.panel} aria-labelledby="admin-requests-list-title">
      <div className={styles.heading}><h2 id="admin-requests-list-title">Danh sách yêu cầu</h2><Button icon={<ReloadOutlined/>} onClick={()=>{void load();void loadStatistics()}}>Làm mới</Button></div>
      <div className={styles.filters}>
        <Input className={styles.search} aria-label="Tìm mã yêu cầu, khách hàng hoặc kỹ thuật viên" value={input} onChange={e=>{setInput(e.target.value);if(!e.target.value){setSearch('');setPage(1)}}} onPressEnter={submit} prefix={<SearchOutlined/>} suffix={<Button type="text" size="small" onClick={submit} aria-label="Tìm kiếm">Tìm kiếm</Button>} allowClear placeholder="Tìm yêu cầu, khách hàng hoặc KTV..."/>
        <Select aria-label="Lọc theo trạng thái" allowClear value={status} placeholder="Tất cả trạng thái" onChange={value=>{setStatus(value);setPage(1)}} options={Object.entries(requestStatusMeta).map(([value,meta])=>({value,label:meta.label}))}/>
        <Select aria-label="Lọc theo thiết bị" allowClear value={deviceTypeId} placeholder="Tất cả thiết bị" onChange={value=>{setDeviceTypeId(value);setPage(1)}} options={devices.map(item=>({value:item.id,label:item.name}))}/>
      </div>
      {loading?<div className={styles.loading}><Spin size="large"/></div>:items.length===0?<div className={styles.empty}><Empty description="Không tìm thấy yêu cầu"/></div>:<div className={styles.tableWrap}><table className={styles.table}>
        <thead><tr><th scope="col">Yêu cầu</th><th scope="col">Khách hàng / KTV</th><th scope="col">Lịch hẹn</th><th scope="col">Trạng thái</th><th scope="col"><span className={styles.srOnly}>Chi tiết</span></th></tr></thead>
        <tbody>{items.map(item=>{const meta=inspectionDemoMeta(item)??assignmentMeta(item)??requestStatusMeta[item.status];const schedule=new Date(item.preferredStartAt);return <tr key={item.id}>
          <td><Link className={styles.requestName} to={'/admin/requests/'+item.id} title={item.code}>{item.deviceType.name}<small>{item.problemType.name}</small></Link></td>
          <td><span className={styles.customer}>{item.customer.fullName}</span><small>{item.assignedTechnician?.fullName??'Chưa phân công'}</small></td>
          <td><time dateTime={item.preferredStartAt}><span>{schedule.toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric'})}</span><small>{schedule.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})}</small></time></td>
          <td><Tag className={styles.status} color={meta.color}>{meta.label}</Tag></td>
          <td><Link className={styles.detailLink} to={'/admin/requests/'+item.id} aria-label={'Xem chi tiết '+item.title+' · '+item.code}><EyeOutlined/></Link></td>
        </tr>})}</tbody>
      </table></div>}
      <footer className={styles.footer}><span>{total} yêu cầu{filtered?' phù hợp':''}</span>{total>pageSize&&<Pagination size="small" current={page} pageSize={pageSize} total={total} showSizeChanger={false} onChange={setPage}/>}</footer>
    </section>
  </AdminLayout>
}
