import { CheckCircleOutlined, ClockCircleOutlined, DeleteOutlined, FileImageOutlined, ReloadOutlined, SafetyCertificateOutlined, UploadOutlined, UserOutlined } from '@ant-design/icons'
import { Alert, App, Avatar, Button, Form, Input, InputNumber, Modal, Select, Spin, Tag, Upload } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { http, apiErrorMessage } from '../api/http'
import type { ApiSuccess } from '../types/api'
import { getVetting, removeVetting, reviewVetting, saveVetting, submitVetting, uploadVetting, uploadApprovedPortrait, vettingImage, vettingPortrait,
  type VettingDocument, type VettingProfile } from '../features/technician/technician-vetting.api'
import styles from './TechnicianVettingPanel.module.scss'

const kinds: Record<VettingDocument['kind'], string> = { CERTIFICATE:'Chứng chỉ / bằng nghề', EXPERIENCE:'Xác nhận kinh nghiệm', WORK_PHOTO:'Ảnh công việc đã thực hiện' }
type Fields = { bio:string; experienceYears:number; skillIds:string[] }
type ReviewAction = 'APPROVE'|'REQUEST_ADDITIONS'|'REJECT'
const actionLabels:Record<ReviewAction,string> = { APPROVE:'Duyệt hồ sơ', REQUEST_ADDITIONS:'Yêu cầu bổ sung', REJECT:'Từ chối hồ sơ' }

export function TechnicianVettingPanel({ ownerId, onChange }: {ownerId?:string;onChange?:()=>void}) {
  const admin = Boolean(ownerId)
  const {message,modal} = App.useApp()
  const [form] = Form.useForm<Fields>()
  const [data,setData] = useState<VettingProfile>()
  const [portrait,setPortrait] = useState<{source:string;url:string}>()
  const [portraitError,setPortraitError] = useState(false)
  const [skills,setSkills] = useState<Array<{id:string;name:string}>>([])
  const [error,setError] = useState('')
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [dirty,setDirty] = useState(false)
  const [kind,setKind] = useState<VettingDocument['kind']>('WORK_PHOTO')
  const [preview,setPreview] = useState<{url:string;title:string}>()
  const [decision,setDecision] = useState<ReviewAction>()
  const [note,setNote] = useState('')
  const apply = useCallback((value:VettingProfile) => {
    setData(value); form.setFieldsValue({bio:value.bio??'',experienceYears:value.experienceYears,skillIds:value.skills.map(s=>s.skillId)});setDirty(false)
  },[form])
  const load = useCallback(async()=>{
    setLoading(true);setError('')
    try { const value = await getVetting(ownerId); apply(value) }
    catch(e) {setError(apiErrorMessage(e))} finally {setLoading(false)}
  },[ownerId,apply])
  useEffect(()=>{ void load() },[load])
  // Private images need the authenticated API client; a plain <img src> cannot send its bearer token.
  useEffect(()=>{
    let active=true
    let objectUrl:string|undefined
    const source=data?.avatarUrl
    setPortraitError(false)
    if(source?.startsWith('/api/v1/technician-vetting/portraits/')) {
      void vettingPortrait(source).then(blob=>{
        if(!active)return
        if(!['image/jpeg','image/png','image/webp'].includes(blob.type))throw Error('INVALID_PORTRAIT_IMAGE')
        objectUrl=URL.createObjectURL(blob)
        setPortrait({source,url:objectUrl})
      }).catch(()=>{if(active)setPortraitError(true)})
    }
    return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)}
  },[data])
  useEffect(()=>{ if(!admin) void http.get<ApiSuccess<Array<{id:string;name:string}>>>('/skills').then(r=>setSkills(r.data.data)).catch(e=>setError(apiErrorMessage(e))) },[admin])
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url)},[preview])
  const mutate = async(action:()=>Promise<VettingProfile>,success:string)=>{
    if(busy)return
    setBusy(true)
    try {apply(await action());onChange?.();message.success(success);return true}
    catch(e){message.error(apiErrorMessage(e));return false}finally{setBusy(false)}
  }
  const showImage = async(action:()=>Promise<Blob>,title:string)=>{
    setBusy(true)
    try{const blob=await action();setPreview({url:URL.createObjectURL(blob),title})}catch(e){message.error(apiErrorMessage(e))}finally{setBusy(false)}
  }
  const upload = (file:File,selected:'PORTRAIT'|VettingDocument['kind'])=>{
    if(!data||busy||dirty)return false
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){message.error('Chọn ảnh JPG, PNG hoặc WebP, tối đa 5 MB');return false}
    void mutate(()=>admin&&data.approvalStatus==='APPROVED'&&selected==='PORTRAIT'
      ?uploadApprovedPortrait(data.userId,file,data.avatarUrl):uploadVetting(file,selected,data.version),'Đã lưu ảnh vào hồ sơ')
    return false
  }
  if(loading&&!data)return <div className={styles.state}><Spin/><p>Đang tải hồ sơ xét duyệt…</p></div>
  if(error)return <div className={styles.state}><Alert type="error" showIcon title="Chưa tải được hồ sơ" description={error}/><Button onClick={()=>void load()} icon={<ReloadOutlined/>}>Thử tải lại</Button></div>
  if(!data)return null
  const pending=Boolean(data.submittedAt)&&!data.needsAdditions&&data.approvalStatus==='PENDING'
  const approved=data.approvalStatus==='APPROVED'
  const editable=!admin&&!pending&&!approved
  const status=approved?'Đã được FixLink xét duyệt':data.needsAdditions?'Cần bổ sung hồ sơ':data.approvalStatus==='REJECTED'?'Hồ sơ chưa được duyệt':pending?'Đang chờ xét duyệt':'Cần hoàn thiện hồ sơ'
  const portraitUploaded=Boolean(data.avatarUrl?.startsWith('/api/v1/technician-vetting/portraits/'))
  const send = ()=>modal.confirm({title:'Gửi hồ sơ để Admin xét duyệt?',content:'Bạn sẽ tạm thời không chỉnh sửa hồ sơ trong lúc chờ xét duyệt. Chỉ hồ sơ được duyệt mới được nhận công việc.',okText:'Gửi hồ sơ',cancelText:'Kiểm tra lại',onOk:async()=>{const ok=await mutate(()=>submitVetting(data.version),'Đã gửi hồ sơ xét duyệt');if(!ok)throw Error('SUBMIT_REJECTED')}})
  return <div className={styles.panel}>
    <div className={styles.heading}><div><h2><SafetyCertificateOutlined/> {admin?'Xét duyệt và minh chứng chuyên môn':'Hoàn thiện hồ sơ kỹ thuật viên'}</h2><p>{admin?'Kiểm tra thông tin và minh chứng trước khi đưa ra quyết định.':'Bổ sung thông tin để FixLink xem xét hồ sơ của bạn.'}</p></div><Button icon={<ReloadOutlined/>} disabled={busy||dirty} loading={loading} onClick={()=>void load()}>Làm mới</Button></div>
    <div className={styles.identity}><Avatar className={styles.portrait} size={64} src={portrait?.source===data.avatarUrl?portrait?.url:undefined} icon={<UserOutlined/>} alt={'Ảnh đại diện '+data.fullName}/><div><strong>{data.fullName}</strong><Tag color={approved?'success':data.approvalStatus==='REJECTED'?'error':'gold'} icon={approved?<CheckCircleOutlined/>:<ClockCircleOutlined/>}>{status}</Tag></div><small>Phiên bản {data.version}</small></div>
    {portraitError&&<p role="status" className={styles.hint}>Chưa tải được ảnh đại diện. Bạn bấm “Làm mới” để thử lại.</p>}
    {data.reviewNote&&<Alert className={styles.notice} type={data.approvalStatus==='REJECTED'?'error':'warning'} showIcon title="Nhận xét xét duyệt" description={data.reviewNote}/>}
    <div className={styles.section}><h3>Thông tin chuyên môn</h3>{admin?<dl className={styles.details}><div><dt>Kinh nghiệm</dt><dd>{data.experienceYears} năm</dd></div><div><dt>Kỹ năng</dt><dd>{data.skills.map(s=><Tag key={s.skillId}>{s.name}</Tag>)}</dd></div><div><dt>Giới thiệu</dt><dd>{data.bio||'Chưa cập nhật'}</dd></div></dl>:<Form<Fields> form={form} layout="vertical" onValuesChange={()=>setDirty(true)} onFinish={values=>void mutate(()=>saveVetting({...values,version:data.version}),'Đã lưu thông tin chuyên môn')} disabled={!editable||busy}>
      <div className={styles.fields}><Form.Item label="Kỹ năng chuyên môn" name="skillIds" rules={[{required:true,message:'Chọn ít nhất một kỹ năng'}]}><Select mode="multiple" options={skills.map(s=>({value:s.id,label:s.name}))}/></Form.Item><Form.Item label="Số năm kinh nghiệm" name="experienceYears" rules={[{required:true,message:'Nhập số năm kinh nghiệm'}]}><InputNumber min={0} max={60} precision={0}/></Form.Item></div>
      <Form.Item label="Giới thiệu kinh nghiệm" name="bio"><Input.TextArea rows={3} maxLength={5000} showCount placeholder="Kinh nghiệm và lĩnh vực sửa chữa của bạn"/></Form.Item>
      {editable&&<Button htmlType="submit" type="primary" loading={busy} disabled={!dirty}>Lưu thông tin</Button>}
    </Form>}</div>
    <div className={styles.section}><div className={styles.sectionTitle}><h3>Ảnh đại diện <span>Bắt buộc</span></h3>{portraitUploaded&&<Tag color="success">Đã bổ sung ảnh</Tag>}</div><p>Ảnh rõ khuôn mặt để khách hàng nhận biết kỹ thuật viên.</p><div className={styles.imageActions}>
      {portraitUploaded&&<Button onClick={()=>void showImage(()=>vettingPortrait(data.avatarUrl!), 'Ảnh đại diện')} disabled={busy} icon={<FileImageOutlined/>}>Xem ảnh</Button>}
      {editable&&<Upload accept="image/jpeg,image/png,image/webp" showUploadList={false} beforeUpload={file=>upload(file,'PORTRAIT')} disabled={busy||dirty}><Button icon={<UploadOutlined/>} disabled={busy||dirty}>{portraitUploaded?'Thay ảnh đại diện':'Tải ảnh đại diện'}</Button></Upload>}
      {admin&&approved&&<Upload accept="image/jpeg,image/png,image/webp" showUploadList={false} beforeUpload={file=>upload(file,'PORTRAIT')} disabled={busy}><Button icon={<UploadOutlined/>} disabled={busy}>{portraitUploaded?'Thay ảnh đại diện':'Tải ảnh đại diện'}</Button></Upload>}
    </div></div>
    <div className={styles.section}><div className={styles.sectionTitle}><h3>Minh chứng chuyên môn <span>Ít nhất 1</span></h3><small>{data.documents.length}/4 ảnh</small></div><p>Chứng chỉ không bắt buộc. Bạn có thể bổ sung ảnh công việc hoặc giấy xác nhận kinh nghiệm thay thế.</p>
      {data.documents.length?<ul className={styles.documents}>{data.documents.map(doc=><li key={doc.id}><FileImageOutlined/><div><strong>{kinds[doc.kind]}</strong><small>{Math.max(1,Math.round(doc.sizeBytes/1024))} KB · {new Date(doc.uploadedAt).toLocaleDateString('vi-VN')}</small></div><Button disabled={busy} onClick={()=>void showImage(()=>vettingImage(data.userId,doc.id),kinds[doc.kind])}>Xem ảnh</Button>{editable&&<Button danger type="text" icon={<DeleteOutlined/>} aria-label="Gỡ minh chứng" disabled={busy||dirty} onClick={()=>modal.confirm({title:'Gỡ minh chứng khỏi hồ sơ?',content:'Minh chứng trong lịch sử xét duyệt vẫn được lưu.',okText:'Gỡ minh chứng',cancelText:'Quay lại',onOk:()=>mutate(()=>removeVetting(doc.id,data.version),'Đã gỡ minh chứng').then(()=>undefined)})}/>}</li>)}</ul>:<div className={styles.empty}><FileImageOutlined/> Chưa có minh chứng chuyên môn</div>}
      {editable&&data.documents.length<4&&<div className={styles.evidenceUpload}><Select aria-label="Loại minh chứng" value={kind} onChange={setKind} disabled={busy||dirty} options={Object.entries(kinds).map(([value,label])=>({value,label}))}/><Upload accept="image/jpeg,image/png,image/webp" showUploadList={false} beforeUpload={file=>upload(file,kind)} disabled={busy||dirty}><Button icon={<UploadOutlined/>} disabled={busy||dirty}>Thêm minh chứng</Button></Upload></div>}
      <small className={styles.hint}>JPG, PNG hoặc WebP · Tối đa 5 MB/ảnh. Minh chứng chỉ chủ hồ sơ và Admin được xem. Không tải CCCD hoặc dữ liệu cá nhân không cần thiết.</small>
    </div>
    {dirty&&<p className={styles.saveHint}>Lưu thông tin chuyên môn trước khi thêm ảnh hoặc gửi hồ sơ.</p>}
    {editable&&<div className={styles.footer}><span>Hoàn thiện ảnh đại diện, kỹ năng và minh chứng trước khi gửi.</span><Button type="primary" size="large" disabled={busy||dirty||!portraitUploaded||!data.skills.length||!data.documents.length} onClick={send}>Gửi hồ sơ xét duyệt</Button></div>}
    {pending&&!admin&&<Alert type="info" showIcon title="Hồ sơ đã được gửi" description="Bạn chưa thể nhận việc trong lúc chờ xét duyệt. Nếu cần bổ sung, Admin sẽ ghi nhận xét tại đây."/>}
    {admin&&pending&&<div className={styles.adminActions}>{(['REQUEST_ADDITIONS','REJECT','APPROVE'] as const).map(action=><Button key={action} type={action==='APPROVE'?'primary':'default'} danger={action==='REJECT'} disabled={busy} onClick={()=>{setNote('');setDecision(action)}}>{actionLabels[action]}</Button>)}</div>}
    {admin&&!pending&&<p className={styles.hint}>{approved?'Hồ sơ đã được duyệt. Không xét duyệt lại cùng phiên bản.':'KTV cần hoàn thiện và gửi hồ sơ trước khi bạn có thể xét duyệt.'}</p>}
    <p className={styles.disclaimer}>Xét duyệt hồ sơ dựa trên thông tin được cung cấp, không thay thế kiểm tra tay nghề thực tế.</p>
    <Modal open={Boolean(preview)} title={preview?.title} onCancel={()=>setPreview(undefined)} footer={null} destroyOnHidden>{preview&&<img className={styles.preview} src={preview.url} alt={preview.title}/>}</Modal>
    <Modal open={Boolean(decision)} title={decision?actionLabels[decision]:''} onCancel={()=>{if(!busy)setDecision(undefined)}} closable={!busy} maskClosable={!busy} confirmLoading={busy} okText={decision?actionLabels[decision]:''} cancelText="Quay lại" okButtonProps={{disabled:note.trim().length<2}} onOk={async()=>{
      if(!decision)return;const ok=await mutate(()=>reviewVetting(data.userId,decision,data.version,note.trim()),'Đã lưu kết quả xét duyệt');if(ok)setDecision(undefined)
    }}><p>Ghi rõ kết quả kiểm tra hoặc nội dung KTV cần bổ sung.</p><Input.TextArea aria-label="Nhận xét xét duyệt" value={note} onChange={e=>setNote(e.target.value)} maxLength={2000} rows={4}/></Modal>
  </div>
}
