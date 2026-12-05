import { TechnicianAvatar } from '../components/TechnicianAvatar'
import { CheckOutlined, ClockCircleOutlined, CloseOutlined, EllipsisOutlined, EyeOutlined, LockOutlined, ReloadOutlined, SearchOutlined, StarOutlined, TeamOutlined, UnlockOutlined, UserSwitchOutlined } from '@ant-design/icons'
import { App, Button, Dropdown, Empty, Input, Modal, Pagination, Select, Spin, Tag } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useVettingEnabled } from '../features/technician/useVettingEnabled'
import { apiErrorMessage } from '../api/http'
import { AdminLayout } from '../components/AdminLayout'
import { listAdminTechnicians, updateTechnicianAccountStatus, updateTechnicianApproval, type AdminTechnician, type TechnicianApprovalStatus } from '../features/admin/admin.api'
import styles from './AdminTechniciansPage.module.scss'

const approvalMeta:Record<TechnicianApprovalStatus,{label:string;color:string}> = {
  PENDING:{label:'Chờ duyệt',color:'gold'},
  APPROVED:{label:'Đã duyệt',color:'success'},
  REJECTED:{label:'Đã từ chối',color:'error'}
}
const proficiency:Record<string,string> = {BASIC:'Cơ bản',INTERMEDIATE:'Trung cấp',ADVANCED:'Nâng cao',EXPERT:'Chuyên gia'}

export function AdminTechniciansPage(){
  const vettingEnabled=useVettingEnabled()
  const navigate=useNavigate()
  const {message,modal} = App.useApp()
  const [items,setItems] = useState<AdminTechnician[]>([])
  const [loading,setLoading] = useState(true)
  const [workingId,setWorkingId] = useState<string>()
  const [input,setInput] = useState('')
  const [search,setSearch] = useState('')
  const [status,setStatus] = useState<TechnicianApprovalStatus>()
  const [page,setPage] = useState(1)
  const [total,setTotal] = useState(0)
  const [counts,setCounts] = useState<{all:number;pending:number;approved:number}>()
  const [reviewing,setReviewing] = useState<AdminTechnician>()
  const pageSize = 8

  const loadStatistics = useCallback(async()=>{
    try{
      const [all,pending,approved] = await Promise.all([
        listAdminTechnicians({page:1,pageSize:1}),
        listAdminTechnicians({status:'PENDING',page:1,pageSize:1}),
        listAdminTechnicians({status:'APPROVED',page:1,pageSize:1})
      ])
      setCounts({all:all.pagination.total,pending:pending.pagination.total,approved:approved.pagination.total})
    }catch{setCounts(undefined)}
  },[])
  useEffect(()=>{void loadStatistics()},[loadStatistics])

  const load = useCallback(async()=>{
    setLoading(true)
    try{
      const result = await listAdminTechnicians({search:search||undefined,status,page,pageSize})
      setItems(result.items)
      setTotal(result.pagination.total)
    }catch(error){message.error(apiErrorMessage(error))}
    finally{setLoading(false)}
  },[message,page,search,status])
  useEffect(()=>{void load()},[load])

  const decide = (technician:AdminTechnician,next:'APPROVED'|'REJECTED')=>{ if(vettingEnabled!==false){navigate('/admin/technicians/'+technician.userId);return} return modal.confirm({
    title:next==='APPROVED'?'Duyệt hồ sơ kỹ thuật viên?':'Từ chối hồ sơ kỹ thuật viên?',
    content:`${technician.user.fullName} · ${technician.user.email}`,
    okText:next==='APPROVED'?'Duyệt hồ sơ':'Từ chối',cancelText:'Hủy',
    okButtonProps:{danger:next==='REJECTED'},
    async onOk(){
      setWorkingId(technician.userId)
      try{
        await updateTechnicianApproval(technician.userId,next)
        message.success(next==='APPROVED'?'Đã duyệt hồ sơ kỹ thuật viên':'Đã từ chối hồ sơ kỹ thuật viên')
        setReviewing(undefined)
        await load()
        await loadStatistics()
      }catch(error){message.error(apiErrorMessage(error));throw error}
      finally{setWorkingId(undefined)}
    }
  })
  }
  const toggleAccount = (technician:AdminTechnician,next:'ACTIVE'|'BLOCKED')=>modal.confirm({
    title:next==='BLOCKED'?'Tạm ngưng kỹ thuật viên?':'Mở lại tài khoản kỹ thuật viên?',
    content:next==='BLOCKED'?'KTV sẽ bị đăng xuất và không còn tham gia Matching.':'KTV có thể đăng nhập lại và chuyển sang trạng thái sẵn sàng.',
    okText:next==='BLOCKED'?'Tạm ngưng':'Mở lại',cancelText:'Hủy',
    okButtonProps:{danger:next==='BLOCKED'},
    async onOk(){
      setWorkingId(technician.userId)
      try{
        await updateTechnicianAccountStatus(technician.userId,next)
        message.success(next==='BLOCKED'?'Đã tạm ngưng kỹ thuật viên':'Đã mở lại tài khoản kỹ thuật viên')
        await load()
      }catch(error){message.error(apiErrorMessage(error));throw error}
      finally{setWorkingId(undefined)}
    }
  })
  const submitSearch = ()=>{setPage(1);setSearch(input.trim())}
  const accountMenu = (technician:AdminTechnician)=>{
    if(technician.approvalStatus==='REJECTED')return [{key:'approve',label:'Duyệt lại hồ sơ',icon:<CheckOutlined/>,onClick:()=>decide(technician,'APPROVED')}]
    if(technician.approvalStatus==='APPROVED'&&technician.user.status==='ACTIVE')return [{key:'block',label:'Tạm ngưng tài khoản',icon:<LockOutlined/>,danger:true,onClick:()=>toggleAccount(technician,'BLOCKED')}]
    if(technician.approvalStatus==='APPROVED'&&technician.user.status==='BLOCKED')return [{key:'activate',label:'Mở lại tài khoản',icon:<UnlockOutlined/>,onClick:()=>toggleAccount(technician,'ACTIVE')}]
    return []
  }

  return <AdminLayout active="technicians">
    <div className={styles.intro}><h1>Quản lý kỹ thuật viên</h1><p>Quản lý hồ sơ và năng lực kỹ thuật viên.</p></div>
    <section className={styles.stats} aria-label="Thống kê hồ sơ kỹ thuật viên">
      <article><span className={styles.blue}><TeamOutlined/></span><div><strong>{counts?.all??'—'}</strong><p>Tổng hồ sơ</p></div></article>
      <article><span className={styles.amber}><ClockCircleOutlined/></span><div><strong>{counts?.pending??'—'}</strong><p>Chờ duyệt</p></div></article>
      <article><span className={styles.green}><UserSwitchOutlined/></span><div><strong>{counts?.approved??'—'}</strong><p>Đã duyệt</p></div></article>
    </section>
    <section className={styles.card} aria-labelledby="technician-list-title">
      <div className={styles.heading}><h2 id="technician-list-title">Danh sách kỹ thuật viên</h2><Button icon={<ReloadOutlined/>} onClick={()=>{if(page===1)void load();else setPage(1);void loadStatistics()}}>Làm mới</Button></div>
      <div className={styles.filters}>
        <Input aria-label="Tìm kỹ thuật viên theo tên, email hoặc số điện thoại" value={input} onChange={event=>{setInput(event.target.value);if(!event.target.value){setPage(1);setSearch('')}}} onPressEnter={submitSearch} prefix={<SearchOutlined/>} suffix={<Button type="text" size="small" aria-label="Tìm kiếm" onClick={submitSearch}>Tìm kiếm</Button>} allowClear placeholder="Tìm kỹ thuật viên..."/>
        <Select aria-label="Lọc trạng thái hồ sơ kỹ thuật viên" allowClear placeholder="Tất cả trạng thái" value={status} onChange={value=>{setPage(1);setStatus(value)}} options={Object.entries(approvalMeta).map(([value,meta])=>({value,label:meta.label}))}/>
      </div>
      {loading?<div className={styles.loading}><Spin size="large"/></div>:items.length===0?<div className={styles.empty}><Empty description="Không tìm thấy hồ sơ kỹ thuật viên"/></div>:<div className={styles.tableWrap}>
        <table className={styles.table}><thead><tr><th scope="col">Kỹ thuật viên</th><th scope="col">Kinh nghiệm</th><th scope="col">Đánh giá</th><th scope="col">Trạng thái</th><th scope="col">Thao tác</th></tr></thead><tbody>
          {items.map(technician=>{
            const meta=approvalMeta[technician.approvalStatus]
            const menu=accountMenu(technician)
            return <tr key={technician.id}>
              <td><Link className={styles.person} to={'/admin/technicians/'+technician.userId} title={technician.user.email+(technician.user.phone?' · '+technician.user.phone:'')}>
                <TechnicianAvatar avatarUrl={technician.user.avatarUrl} name={technician.user.fullName} size={64}/><span className={styles.identity}><strong>{technician.user.fullName}</strong><small>{technician.completedJobCount} công việc</small></span>
              </Link></td>
              <td>{technician.experienceYears} năm</td>
              <td>{technician.reviewCount>0?<span className={styles.rating} title={technician.reviewCount+' lượt đánh giá'}><StarOutlined/> {Number(technician.averageRating).toFixed(1)}</span>:<span className={styles.muted}>—</span>}</td>
              <td><div className={styles.statuses}><Tag className={styles.status} color={meta.color}>{meta.label}</Tag>{technician.user.status==='BLOCKED'&&<Tag className={styles.status} color="error">Tạm ngưng</Tag>}</div></td>
              <td><div className={styles.actions}>{technician.approvalStatus==='PENDING'?<Button className={styles.reviewButton} type="primary" loading={workingId===technician.userId} onClick={()=>vettingEnabled!==false?navigate('/admin/technicians/'+technician.userId):setReviewing(technician)} aria-label={'Xét duyệt hồ sơ '+technician.user.fullName}>Xét duyệt</Button>:<>
                <Link to={'/admin/technicians/'+technician.userId} title="Xem hồ sơ" aria-label={'Xem hồ sơ '+technician.user.fullName}><EyeOutlined/></Link>
                {menu.length>0&&<Dropdown trigger={['click']} menu={{items:menu}} placement="bottomRight"><Button type="text" icon={<EllipsisOutlined/>} title="Thao tác khác" aria-label={'Thao tác khác cho '+technician.user.fullName} loading={workingId===technician.userId}/></Dropdown>}
              </>}</div></td>
            </tr>
          })}
        </tbody></table>
      </div>}
      <footer className={styles.footer}><span>Hiển thị {items.length} / {total} kỹ thuật viên{search||status?' phù hợp':''}</span>{total>pageSize&&<Pagination size="small" current={page} pageSize={pageSize} total={total} showSizeChanger={false} onChange={setPage}/>}</footer>
    </section>
    <Modal open={Boolean(reviewing)} title="Xét duyệt hồ sơ kỹ thuật viên" onCancel={()=>setReviewing(undefined)} footer={reviewing?<div className={styles.reviewActions}>
      <Link to={'/admin/technicians/'+reviewing.userId}>Xem hồ sơ đầy đủ</Link>
      <Button danger icon={<CloseOutlined/>} loading={workingId===reviewing.userId} onClick={()=>decide(reviewing,'REJECTED')}>Từ chối</Button>
      <Button type="primary" icon={<CheckOutlined/>} loading={workingId===reviewing.userId} onClick={()=>decide(reviewing,'APPROVED')}>Duyệt hồ sơ</Button>
    </div>:null}>
      {reviewing&&<div className={styles.reviewContent}>
        <h3>{reviewing.user.fullName}</h3><p>{reviewing.user.email}{reviewing.user.phone?' · '+reviewing.user.phone:''}</p>
        <dl><div><dt>Kinh nghiệm</dt><dd>{reviewing.experienceYears} năm</dd></div><div><dt>Bán kính phục vụ</dt><dd>{reviewing.serviceRadiusKm} km</dd></div><div><dt>Ngày tham gia</dt><dd>{new Date(reviewing.createdAt).toLocaleDateString('vi-VN')}</dd></div><div><dt>Giới thiệu</dt><dd>{reviewing.bio||'Kỹ thuật viên chưa cập nhật phần giới thiệu.'}</dd></div></dl>
        <h4>Kỹ năng chuyên môn</h4><div className={styles.skills}>{reviewing.skills.length?reviewing.skills.map(item=><Tag key={item.skill.id}>{item.skill.name} · {proficiency[item.proficiencyLevel]||item.proficiencyLevel}</Tag>):<span>Chưa cập nhật kỹ năng</span>}</div>
      </div>}
    </Modal>
  </AdminLayout>
}
