import { Alert, Button, Select } from 'antd'
import { useEffect, useState } from 'react'
import { useAuth } from '../features/auth/useAuth'
import { listAdminTechnicians } from '../features/admin/admin.api'
import { apiErrorMessage } from '../api/http'
import { TechnicianVettingPanel } from '../components/TechnicianVettingPanel'

// Rendered only by the dedicated 5174 test build. No main dashboard replacement.
export function TechnicianVettingTestPage() {
  const {user,signOut}=useAuth()
  const [owner,setOwner]=useState<string>()
  const [items,setItems]=useState<Array<{value:string;label:string}>>([])
  const [error,setError]=useState('')
  const admin=user?.role==='ADMIN'
  useEffect(()=>{
    if(!admin)return
    void (async()=>{
      const options:Array<{value:string;label:string}>=[]
      let page=1,totalPages=1
      do {
        const result=await listAdminTechnicians({page,pageSize:50})
        options.push(...result.items.map(p=>({value:p.userId,label:`${p.user.fullName} · ${p.approvalStatus}`})))
        totalPages=result.pagination.totalPages;page++
      }while(page<=totalPages)
      setItems(options)
    })().catch(e=>setError(apiErrorMessage(e)))
  },[admin])
  return <main style={{maxWidth:960,margin:'24px auto',padding:'0 16px'}}>
    <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:16,marginBottom:16}}><strong>FixLink · Xét duyệt KTV</strong><Button onClick={()=>void signOut()}>Đăng xuất</Button></header>
    <Alert type="warning" showIcon title="Bản kiểm thử riêng · 5174 / 3001 / clone 3308" description="Thao tác tại đây chỉ lưu trên clone xét duyệt. Không gửi email và không thay đổi dữ liệu bản chính." style={{marginBottom:16}}/>
    {admin&&<section style={{marginBottom:16}}><h2>Chọn hồ sơ cần kiểm tra</h2><Select style={{width:'100%'}} showSearch optionFilterProp="label" placeholder="Chọn kỹ thuật viên" options={items} value={owner} onChange={setOwner}/>{error&&<Alert type="error" title={error}/>}</section>}
    {(!admin||owner)&&<TechnicianVettingPanel key={owner??'me'} ownerId={admin?owner:undefined}/>}
  </main>
}
