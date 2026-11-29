import { DownOutlined, EditOutlined, InfoCircleOutlined, PlusOutlined, ProfileOutlined, RightOutlined, UnorderedListOutlined } from '@ant-design/icons'
import { App, Button, Empty, Form, Input, InputNumber, Modal, Select, Spin, Switch } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { apiErrorMessage } from '../api/http'
import { AdminLayout } from '../components/AdminLayout'
import { HomeApplianceIcon } from '../components/HomeApplianceIcon'
import { applianceKind } from '../features/service-request/dashboard-presentation'
import { createAdminDeviceType, createAdminProblemType, getAdminCatalog, getAdminSkills, updateAdminDeviceType, updateAdminProblemType, type AdminDeviceType, type AdminProblemType, type AdminSkill } from '../features/admin/admin.api'
import styles from './AdminCatalogPage.module.scss'

type Editor={kind:'device';item?:AdminDeviceType}|{kind:'problem';device:AdminDeviceType;item?:AdminProblemType}

function CatalogDeviceIcon({name}:{name:string}){
  if(name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes('quat'))return <svg width="22" height="22" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="16" cy="16" r="2.5"/><path d="M16 13.5C7 11 10 3 14 4c3 .7 4 4 3 9M18.5 16c2.5-9 10.5-6 9.5-2-1 3-4 4-9 3M16 18.5c9 2.5 6 10.5 2 9.5-3-.7-4-4-3-9M13.5 16C11 25 3 22 4 18c.7-3 4-4 9-3"/></svg>
  return <HomeApplianceIcon kind={applianceKind(name)} size={22}/>
}

export function AdminCatalogPage(){
 const {message}=App.useApp()
 const [items,setItems]=useState<AdminDeviceType[]>([])
 const [skills,setSkills]=useState<AdminSkill[]>([])
 const [loading,setLoading]=useState(true)
 const [editor,setEditor]=useState<Editor>()
 const [saving,setSaving]=useState(false)
 const [selectedId,setSelectedId]=useState<string>()
 const [form]=Form.useForm()
 const load=useCallback(async(showLoading=false)=>{if(showLoading)setLoading(true);try{const[catalog,availableSkills]=await Promise.all([getAdminCatalog(),getAdminSkills()]);setItems(catalog);setSkills(availableSkills)}catch(error){message.error(apiErrorMessage(error))}finally{if(showLoading)setLoading(false)}},[message]);useEffect(()=>{void load(true)},[load])
 const open=(value:Editor)=>{setEditor(value);if(value.kind==='device')form.setFieldsValue({name:value.item?.name,description:value.item?.description,inspectionFee:Number(value.item?.inspectionFee??0),isActive:value.item?.isActive??true});else form.setFieldsValue({name:value.item?.name,description:value.item?.description,estimatedDurationMinutes:value.item?.estimatedDurationMinutes??60,isActive:value.item?.isActive??true,requiredSkillIds:value.item?.requiredSkills.map(skill=>skill.id)??[]})}
 const close=()=>{setEditor(undefined);form.resetFields()}
 const save=async()=>{const values=await form.validateFields();setSaving(true);try{if(editor?.kind==='device'){if(editor.item)await updateAdminDeviceType(editor.item.id,values);else await createAdminDeviceType({name:values.name,description:values.description||undefined,inspectionFee:values.inspectionFee})}else if(editor?.kind==='problem'){if(editor.item)await updateAdminProblemType(editor.item.id,values);else await createAdminProblemType({deviceTypeId:editor.device.id,name:values.name,description:values.description||undefined,estimatedDurationMinutes:values.estimatedDurationMinutes,requiredSkillIds:values.requiredSkillIds??[]})}message.success('Đã lưu danh mục');close();await load()}catch(error){message.error(apiErrorMessage(error))}finally{setSaving(false)}}
 const toggle=async(kind:'device'|'problem',id:string,isActive:boolean)=>{try{if(kind==='device')await updateAdminDeviceType(id,{isActive});else await updateAdminProblemType(id,{isActive});message.success(isActive?'Đã kích hoạt':'Đã ngừng hoạt động');await load()}catch(error){message.error(apiErrorMessage(error))}}
 const totalProblems=items.reduce((sum,item)=>sum+item.problemTypes.length,0)
 const selectedDevice=items.find(item=>item.id===selectedId)??items[0]

 return <AdminLayout active="catalog">
  <div className={styles.intro}><h1>Quản lý dịch vụ</h1><p>Quản lý danh mục thiết bị và loại sự cố.</p></div>
  <section className={styles.stats} aria-label="Thống kê danh mục dịch vụ">
   <article><span><UnorderedListOutlined/></span><div><strong>{loading?'—':items.length}</strong><p>Loại thiết bị</p></div></article>
   <article><span><ProfileOutlined/></span><div><strong>{loading?'—':totalProblems}</strong><p>Loại sự cố</p></div></article>
  </section>
  <section className={styles.catalog} aria-labelledby="device-catalog-title">
   <div className={styles.heading}><h2 id="device-catalog-title">Danh mục thiết bị</h2><Button type="primary" icon={<PlusOutlined/>} onClick={()=>open({kind:'device'})}>Thêm thiết bị</Button></div>
   {loading?<div className={styles.loading}><Spin size="large"/></div>:!selectedDevice?<div className={styles.empty}><Empty description="Chưa có danh mục thiết bị"/></div>:<div className={styles.catalogGrid}>
    <nav className={styles.devices} aria-label="Chọn loại thiết bị">{items.map(device=><button key={device.id} aria-pressed={selectedDevice.id===device.id} className={selectedDevice.id===device.id?styles.selected:undefined} onClick={()=>setSelectedId(device.id)} title={device.name+(!device.isActive?' · Đã ngừng hoạt động':'')}>
     <span className={styles.deviceIcon}><CatalogDeviceIcon name={device.name}/></span><span><strong>{device.name}</strong><small>{device.problemTypes.length} sự cố{!device.isActive?' · Đã ngừng':''}</small></span><RightOutlined/>
    </button>)}</nav>
    <section className={styles.deviceDetail} aria-label={'Chi tiết thiết bị '+selectedDevice.name} key={selectedDevice.id}>
     <div className={styles.deviceHeading}>
      <span className={styles.largeIcon}><CatalogDeviceIcon name={selectedDevice.name}/></span>
      <div><h3>{selectedDevice.name}</h3><span className={selectedDevice.isActive?styles.activeStatus:styles.inactiveStatus}><i aria-hidden="true"/>{selectedDevice.isActive?'Đang hoạt động':'Đã ngừng hoạt động'}</span></div>
      <div className={styles.deviceActions}><Button type="text" icon={<EditOutlined/>} aria-label={'Sửa thiết bị '+selectedDevice.name} title="Sửa thiết bị" onClick={()=>open({kind:'device',item:selectedDevice})}/><Switch size="small" aria-label={'Hoạt động thiết bị '+selectedDevice.name} title={selectedDevice.isActive?'Ngừng hoạt động thiết bị':'Kích hoạt thiết bị'} checked={selectedDevice.isActive} onChange={checked=>void toggle('device',selectedDevice.id,checked)}/></div>
     </div>
     {selectedDevice.description&&<p className={styles.description}>{selectedDevice.description}</p>}
     <div className={styles.fee}><span>Phí kiểm tra tại nhà</span><strong>{Number(selectedDevice.inspectionFee).toLocaleString('vi-VN')}đ</strong><small>{selectedDevice._count.serviceRequests} yêu cầu đã sử dụng danh mục này</small></div>
     <div className={styles.problemHeading}><h4>Loại sự cố ({selectedDevice.problemTypes.length})</h4><Button size="small" icon={<PlusOutlined/>} disabled={!selectedDevice.isActive} onClick={()=>open({kind:'problem',device:selectedDevice})}>Thêm sự cố</Button></div>
     {selectedDevice.problemTypes.length===0?<p className={styles.noProblems}>Chưa có loại sự cố.</p>:<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">Sự cố</th><th scope="col">Dự kiến</th><th scope="col"><span className={styles.srOnly}>Thao tác</span></th></tr></thead><tbody>{selectedDevice.problemTypes.map(problem=><tr key={problem.id}>
      <td><details className={styles.problemInfo}><summary title="Mở thông tin sự cố"><strong>{problem.name}</strong><span className={problem.isActive?styles.activeStatus:styles.inactiveStatus}>{problem.isActive?'Hoạt động':'Đã ngừng'}<DownOutlined/></span></summary><div><p>{problem.description||'Chưa có mô tả.'}</p><p>{problem._count.serviceRequests} yêu cầu đã sử dụng</p><p><b>Kỹ năng bắt buộc:</b> {problem.requiredSkills.length?problem.requiredSkills.map(skill=>skill.name).join(', '):'Chưa thiết lập'}</p></div></details></td>
      <td>{problem.estimatedDurationMinutes} phút</td>
      <td><div className={styles.problemActions}><Button type="text" size="small" icon={<EditOutlined/>} aria-label={'Sửa sự cố '+problem.name} title="Sửa sự cố" onClick={()=>open({kind:'problem',device:selectedDevice,item:problem})}/><Switch size="small" aria-label={'Hoạt động sự cố '+problem.name} title={problem.isActive?'Ngừng hoạt động sự cố':'Kích hoạt sự cố'} checked={problem.isActive} disabled={!selectedDevice.isActive} onChange={checked=>void toggle('problem',problem.id,checked)}/></div></td>
     </tr>)}</tbody></table></div>}
    </section>
   </div>}
  </section>
  <p className={styles.notice}><InfoCircleOutlined/> Ngừng hoạt động thay vì xóa danh mục để bảo toàn lịch sử dịch vụ.</p>
  <Modal title={editor?.kind==='device'?(editor.item?'Chỉnh sửa loại thiết bị':'Thêm loại thiết bị'):(editor?.item?'Chỉnh sửa loại sự cố':'Thêm loại sự cố')} open={Boolean(editor)} onCancel={close} onOk={()=>void save()} confirmLoading={saving} okText="Lưu" cancelText="Hủy" destroyOnHidden><Form form={form} layout="vertical"><Form.Item name="name" label="Tên" rules={[{required:true,message:'Vui lòng nhập tên'},{min:2,message:'Tên phải có ít nhất 2 ký tự'}]}><Input maxLength={editor?.kind==='problem'?200:150}/></Form.Item><Form.Item name="description" label="Mô tả"><Input.TextArea rows={3} maxLength={5000}/></Form.Item>{editor?.kind==='device'&&<Form.Item name="inspectionFee" label="Phí kiểm tra tại nhà" extra="Khoản phí khách phải biết trước khi gửi yêu cầu; đơn vị VNĐ." rules={[{required:true,message:'Vui lòng nhập phí kiểm tra'}]}><InputNumber min={0} max={10000000} step={10000} addonAfter="đ" style={{width:'100%'}}/></Form.Item>}{editor?.kind==='problem'&&<><Form.Item name="estimatedDurationMinutes" label="Thời gian dự kiến (phút)" rules={[{required:true,message:'Vui lòng nhập thời gian'}]}><InputNumber min={15} max={1440} step={15} style={{width:'100%'}}/></Form.Item><Form.Item name="requiredSkillIds" label="Kỹ năng bắt buộc" extra="Matching chỉ đề xuất kỹ thuật viên có kỹ năng đã được Admin duyệt."><Select mode="multiple" allowClear placeholder="Chọn kỹ năng" options={skills.map(skill=>({value:skill.id,label:skill.name}))}/></Form.Item></>}{editor&&('item'in editor)&&editor.item&&<Form.Item name="isActive" label="Trạng thái" valuePropName="checked"><Switch checkedChildren="Hoạt động" unCheckedChildren="Ngừng"/></Form.Item>}</Form></Modal>
 </AdminLayout>
}
