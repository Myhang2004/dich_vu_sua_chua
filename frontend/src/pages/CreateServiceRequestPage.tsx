import { ArrowLeftOutlined, ArrowRightOutlined, CalendarOutlined, CheckCircleFilled, EditOutlined, EnvironmentOutlined, InfoCircleOutlined, PictureOutlined, SafetyCertificateOutlined, SearchOutlined, ThunderboltOutlined, ToolOutlined } from '@ant-design/icons'
import { Alert, Button, Checkbox, Form, Input, message, Radio, Select, Spin, Steps, Upload, type UploadFile, type UploadProps } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { LocationPicker } from '../components/map/LocationPicker'
import {IncidentAnalysisPanel} from '../components/IncidentAnalysisPanel'
import {HomeApplianceIcon} from '../components/HomeApplianceIcon'
import {applianceKind} from '../features/service-request/dashboard-presentation'
import {useAddressMapSync} from '../features/service-request/useAddressMapSync'
import { cityOptions, daNangDistricts, timeSlotOptions } from '../data/da-nang-locations'
import { DA_NANG_LOCATION_ERROR, isWithinDaNang } from '../data/da-nang-location-bounds'
import { useAuth } from '../features/auth/useAuth'
import { createServiceRequest, getDeviceTypes, getProblemTypes, uploadServiceRequestImages, type CreateServiceRequestInput, type DeviceType, type ProblemType } from '../features/service-request/service-request.api'
import styles from './CreateServiceRequestPage.module.scss'

type FormValues = Omit<CreateServiceRequestInput, 'preferredStartAt' | 'preferredEndAt'> & { serviceDate: string; timeSlot: string; inspectionFeeAccepted: boolean }
const stepFields: (keyof FormValues)[][] = [
  ['deviceTypeId', 'problemTypeId', 'description', 'priority', 'inspectionFeeAccepted'],
  ['contactName', 'contactPhone', 'addressLine', 'ward', 'district', 'city', 'latitude', 'longitude', 'serviceDate', 'timeSlot'],
]

export function CreateServiceRequestPage() {
  const { user } = useAuth(); const navigate = useNavigate(); const [form] = Form.useForm<FormValues>()
  const [step, setStep] = useState(0); const [devices, setDevices] = useState<DeviceType[]>([]); const [problems, setProblems] = useState<ProblemType[]>([])
  const [loadingCatalog, setLoadingCatalog] = useState(true); const [loadingProblems, setLoadingProblems] = useState(false); const [submitting, setSubmitting] = useState(false)
  const [imageFiles, setImageFiles] = useState<UploadFile[]>([])
  const [previewImages,setPreviewImages]=useState<Array<{uid:string;name:string;url:string}>>([])
  useEffect(()=>{const previews=imageFiles.flatMap(file=>file.originFileObj?[{uid:file.uid,name:file.name,url:URL.createObjectURL(file.originFileObj)}]:[]);setPreviewImages(previews);return()=>{previews.forEach(image=>URL.revokeObjectURL(image.url))}},[imageFiles])
  const locationSync=useAddressMapSync(()=>form.getFieldsValue(true),fields=>form.setFieldsValue(fields))
  // Theo dõi cả những trường đã tạm ẩn khi chuyển bước để trang xác nhận
  // luôn đọc được toàn bộ dữ liệu đã nhập.
  const values = Form.useWatch([], { form, preserve: true }) as FormValues | undefined
  const selectedDevice = useMemo(() => devices.find(item => item.id === values?.deviceTypeId), [devices, values?.deviceTypeId])
  const selectedProblem = useMemo(() => problems.find(item => item.id === values?.problemTypeId), [problems, values?.problemTypeId])
  const generatedTitle = selectedDevice && selectedProblem ? `${selectedDevice.name} - ${selectedProblem.name}` : ''
  const wards = useMemo(() => daNangDistricts.find(item => item.value === values?.district)?.wards ?? [], [values?.district])
  const fullAddress = [values?.addressLine, values?.ward, values?.district, values?.city].filter(Boolean).join(', ')

  useEffect(() => { getDeviceTypes().then(setDevices).catch(error => message.error(apiErrorMessage(error))).finally(() => setLoadingCatalog(false)) }, [])
  const selectDevice = async (id: string) => {
    form.setFieldsValue({ problemTypeId: undefined as unknown as string, inspectionFeeAccepted: false }); setProblems([]); setLoadingProblems(true)
    try { setProblems(await getProblemTypes(id)) } catch (error) { message.error(apiErrorMessage(error)) } finally { setLoadingProblems(false) }
  }
  const selectDistrict = () => form.setFieldValue('ward', undefined)
  const beforeImageUpload: UploadProps['beforeUpload'] = file => {
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) { message.warning('Chỉ chọn ảnh JPG, PNG hoặc WebP'); return Upload.LIST_IGNORE }
    if (file.size > 5 * 1024 * 1024) { message.warning('Mỗi ảnh không được vượt quá 5 MB'); return Upload.LIST_IGNORE }
    return false
  }
  const next = async () => { await form.validateFields(stepFields[step]);if(step===1&&!locationSync.ready){message.warning(locationSync.status==='syncing'?'Đang cập nhật vị trí, vui lòng đợi trong giây lát':'Vui lòng đặt ghim theo địa chỉ đã nhập trước khi tiếp tục');return} setStep(current => current + 1); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const submit = async () => {
    try {
      // Các trường của bước 1–2 đang unmount ở màn hình xác nhận nhưng vẫn
      // được Ant Form lưu lại nhờ `preserve`. Lấy toàn bộ store thay vì chỉ
      // lấy các field đang hiển thị ở bước 3.
      const data = form.getFieldsValue(true) as FormValues
      if(!locationSync.ready){message.warning('Vui lòng kiểm tra lại vị trí sửa chữa');setStep(1);return}
      if (!isWithinDaNang(Number(data.latitude), Number(data.longitude))) {
        message.warning(DA_NANG_LOCATION_ERROR); setStep(1); return
      }
      if (!data.serviceDate || !data.timeSlot) {
        message.warning('Vui lòng quay lại và chọn ngày cùng khung giờ mong muốn')
        return
      }
      setSubmitting(true)
      const [startTime, endTime] = data.timeSlot.split('-')
      if (!startTime || !endTime) throw new Error('Khung giờ không hợp lệ')
      const { serviceDate: _serviceDate, timeSlot: _timeSlot, inspectionFeeAccepted: _inspectionFeeAccepted, ...requestData } = data
      const created = await createServiceRequest({ ...requestData, latitude: Number(data.latitude), longitude: Number(data.longitude), preferredStartAt: new Date(`${data.serviceDate}T${startTime}:00`).toISOString(), preferredEndAt: new Date(`${data.serviceDate}T${endTime}:00`).toISOString() })
      const files = imageFiles.flatMap(item => item.originFileObj ? [item.originFileObj] : [])
      if (files.length) {
        try { await uploadServiceRequestImages(created.id, files) }
        catch (uploadError) { message.warning(`Yêu cầu đã được tạo nhưng chưa tải được ảnh: ${apiErrorMessage(uploadError)}`) }
      }
      navigate(`/requests/${created.id}/submitted`, { replace: true })
    } catch (error) { if (!(error && typeof error === 'object' && 'errorFields' in error)) message.error(apiErrorMessage(error)) } finally { setSubmitting(false) }
  }
  if (loadingCatalog) return <div className={styles.loading}><Spin size="large" tip="Đang tải danh mục dịch vụ"><div /></Spin></div>

  return <div className={styles.page}>
    <header><div className={styles.headerInner}><a href="/app" className={styles.brand}><span><ToolOutlined /></span><b>FixLink</b></a><button onClick={() => navigate('/app')}><ArrowLeftOutlined /> Về tổng quan</button></div></header>
    <main>
      <div className={styles.intro}><span>TẠO YÊU CẦU MỚI</span><h1>{step===2?'Xác nhận yêu cầu sửa chữa':step===1?'Bạn muốn sửa chữa ở đâu và khi nào?':'Thiết bị của bạn đang gặp vấn đề gì?'}</h1><p>{step===2?'Xem lại thông tin bên dưới trước khi gửi đến FixLink.':step===1?'Chọn địa chỉ và thời gian thuận tiện để kỹ thuật viên đến hỗ trợ.':'Cung cấp thông tin để FixLink tìm kỹ thuật viên phù hợp nhất.'}</p></div>
      <Steps className={styles.steps} responsive={false} size="small" current={step} items={[{ title: 'Mô tả sự cố',icon:step>0?<CheckCircleFilled className={styles.completedStep}/>:undefined }, { title: 'Địa chỉ & thời gian',icon:step>1?<CheckCircleFilled className={styles.completedStep}/>:undefined }, { title: 'Xác nhận' }]} />
      <div className={`${styles.layout} ${step===0?styles.incidentLayout:step===1?styles.addressLayout:styles.confirmLayout}`}>
        <section className={styles.formCard}>
          <Form form={form} layout="vertical" requiredMark="optional" onValuesChange={changed=>{if(['addressLine','ward','district','city'].some(key=>key in changed))locationSync.addressChanged()}} initialValues={{ priority: 'NORMAL', contactName: user?.fullName, contactPhone: user?.phone??undefined, city: 'Đà Nẵng' }}>
            {step === 0 && <>
              <div className={styles.formTitle}><h2>Thông tin thiết bị</h2><p>Chọn thiết bị cần sửa, sau đó mô tả tình trạng bạn đang gặp.</p></div>
              <Form.Item name="deviceTypeId" label="Thiết bị nào đang cần sửa?" rules={[{ required:true,message:'Vui lòng chọn loại thiết bị' }]}><Radio.Group className={styles.deviceChoices} onChange={event=>void selectDevice(event.target.value)}>{devices.map(item=><Radio.Button key={item.id} value={item.id}><HomeApplianceIcon kind={applianceKind(item.name)} size={27}/><span>{item.name}</span>{values?.deviceTypeId===item.id&&<CheckCircleFilled className={styles.selectedCheck}/>}</Radio.Button>)}</Radio.Group></Form.Item>
              <Form.Item name="problemTypeId" label="Loại sự cố" rules={[{ required:true,message:'Vui lòng chọn loại sự cố' }]}><Select size="large" loading={loadingProblems} disabled={!values?.deviceTypeId} placeholder={values?.deviceTypeId ? 'Chọn sự cố đang gặp' : 'Hãy chọn thiết bị trước'} options={problems.map(item => ({ value:item.id,label:item.name }))} /></Form.Item>
              <div className={styles.detailsGrid}><Form.Item name="description" label={<span className={styles.detailLabel}><strong>Mô tả chi tiết</strong><small>Mô tả dấu hiệu và tình trạng thiết bị.</small></span>} rules={[{ required:true,min:10,max:5000,message:'Mô tả cần ít nhất 10 ký tự' }]}><Input.TextArea rows={4} showCount maxLength={5000} placeholder="Nhập nội dung mô tả..." /></Form.Item>
              <div className={`${styles.imageField} ${!imageFiles.length?styles.emptyUpload:''}`}><div className={styles.detailLabel}><strong>Hình ảnh sự cố <span>(Tùy chọn)</span></strong><small>Giúp KTV và AI hiểu rõ sự cố.</small></div><Upload accept="image/jpeg,image/png,image/webp" listType="picture-card" fileList={imageFiles} beforeUpload={beforeImageUpload} onChange={({fileList})=>setImageFiles(fileList.slice(0,5))} multiple>{imageFiles.length<5&&<button type="button"><PictureOutlined/><strong>{imageFiles.length?'Thêm ảnh':'Thêm hình ảnh thiết bị'}</strong><small>Tối đa 5 ảnh · 5 MB/ảnh</small></button>}</Upload></div></div>
              <IncidentAnalysisPanel key={JSON.stringify([values?.deviceTypeId,imageFiles.map(file=>file.uid),problems.map(problem=>problem.id)])} deviceTypeId={values?.deviceTypeId??''} deviceName={selectedDevice?.name??''} description={values?.description??''} images={imageFiles.flatMap(file=>file.originFileObj?[{uid:file.uid,name:file.name,file:file.originFileObj}]:[])} problems={problems} currentProblemId={values?.problemTypeId} onApply={id=>{if(!problems.some(problem=>problem.id===id&&problem.deviceTypeId===form.getFieldValue('deviceTypeId'))){message.warning('Thiết bị đã thay đổi. Vui lòng phân tích lại.');return}form.setFieldValue('problemTypeId',id);void form.validateFields(['problemTypeId']).catch(()=>{});message.success('Đã dùng gợi ý AI. Bạn có thể thay đổi lại.')}}/>
              <Form.Item name="priority" label="Bạn cần hỗ trợ khi nào?"><Radio.Group className={styles.priorityChoices}><Radio.Button value="NORMAL"><CalendarOutlined/><strong>Thông thường</strong><small>Theo lịch hẹn bạn chọn</small></Radio.Button><Radio.Button value="URGENT"><ThunderboltOutlined/><strong>Cần sửa gấp</strong><small>Ưu tiên tìm KTV sớm, tùy khả năng đáp ứng</small></Radio.Button></Radio.Group></Form.Item>
              {selectedDevice&&<div className={styles.inspectionBox}>
              {selectedDevice&&<Alert className={styles.feeNotice} type="info" showIcon message={`Phí kiểm tra tại nhà: ${Number(selectedDevice.inspectionFee).toLocaleString('vi-VN')}đ`} description="Khoản phí này áp dụng khi kỹ thuật viên đã đến và kiểm tra thiết bị, kể cả khi bạn không tiếp tục sửa chữa. Nếu sửa chữa, phí sẽ được đối trừ theo báo giá."/>}
              {selectedDevice&&<Form.Item name="inspectionFeeAccepted" valuePropName="checked" rules={[{validator:(_,checked)=>checked?Promise.resolve():Promise.reject(new Error('Bạn cần xác nhận đã biết phí kiểm tra'))}]}><Checkbox>Tôi đã đọc và đồng ý với phí kiểm tra tại nhà.</Checkbox></Form.Item>}
              </div>}
            </>}
            {step === 1 && <>
              <div className={styles.addressGrid}><section className={styles.addressFields} aria-labelledby="repair-address-title"><div className={styles.addressHeading}><h2 id="repair-address-title"><EnvironmentOutlined/> Địa chỉ sửa chữa</h2><p>Thông tin liên hệ và địa chỉ kỹ thuật viên sẽ đến.</p></div>
              <div className={styles.stackedFields}><Form.Item name="contactName" label="Người liên hệ" rules={[{ required:true,min:2,message:'Vui lòng nhập tên người liên hệ' }]}><Input size="large" /></Form.Item><Form.Item name="contactPhone" label="Số điện thoại" rules={[{ required:true,pattern:/^(?:\+84|0)(?:3|5|7|8|9)\d{8}$/,message:'Số điện thoại không hợp lệ' }]}><Input size="large" placeholder="09xxxxxxxx" /></Form.Item></div>
              <div className={styles.twoCols}><Form.Item name="city" label="Tỉnh/Thành phố" rules={[{ required:true,message:'Vui lòng chọn tỉnh/thành phố' }]}><Select size="large" options={cityOptions} /></Form.Item><Form.Item name="district" label="Quận/Huyện" rules={[{ required:true,message:'Vui lòng chọn quận/huyện' }]}><Select size="large" placeholder="Chọn quận/huyện" options={daNangDistricts} onChange={selectDistrict} /></Form.Item></div>
              <div className={styles.stackedFields}><Form.Item name="ward" label="Phường/Xã" rules={[{ required:true,message:'Vui lòng chọn phường/xã' }]}><Select size="large" disabled={!values?.district} placeholder="Chọn phường/xã" options={wards} /></Form.Item><Form.Item name="addressLine" label="Số nhà, tên đường" rules={[{ required:true,min:5,message:'Vui lòng nhập địa chỉ cụ thể' }]}><Input size="large" placeholder="Ví dụ: 102 Tô Hữu" /></Form.Item></div>
              <Form.Item className={styles.addressNote} name="addressNote" label="Ghi chú địa chỉ" rules={[{max:500,message:'Ghi chú tối đa 500 ký tự'}]}><Input.TextArea rows={3} maxLength={500} showCount placeholder="Ví dụ: Tầng 3, nhà bên cạnh cửa hàng ABC, gọi trước khi đến..." /></Form.Item>
              </section><section className={styles.addressMap} aria-labelledby="repair-location-title"><div className={styles.addressHeading}><h2 id="repair-location-title"><EnvironmentOutlined/> Vị trí sửa chữa</h2><p>Nhập địa chỉ để tìm vị trí, hoặc kéo ghim để điều chỉnh.</p></div>
              <Form.Item className={styles.hiddenCoordinate} name="latitude" rules={[{ required:true,message:'Vui lòng chọn vị trí trên bản đồ' }]}><Input /></Form.Item><Form.Item className={styles.hiddenCoordinate} name="longitude" rules={[{ required:true,message:'Vui lòng chọn vị trí trên bản đồ' }]}><Input /></Form.Item>
              <LocationPicker latitude={values?.latitude} longitude={values?.longitude} address={fullAddress} positionConfirmed={locationSync.ready || locationSync.pinSelected} onLocate={locationSync.locate} onChange={locationSync.positionChanged} />
              {locationSync.hint&&<p className={styles.mapHint}><InfoCircleOutlined/> {locationSync.status==='syncing'&&<Spin size="small"/>} {locationSync.hint}</p>}
              <Button className={styles.findLocation} icon={<SearchOutlined/>} disabled={locationSync.status==='syncing'} onClick={locationSync.searchAddress}>Tìm lại theo địa chỉ đã nhập</Button>
              {locationSync.choices.length>0&&<Select<number> style={{width:'100%',marginTop:8}} placeholder="Chọn vị trí gần đúng, hoặc đặt ghim thủ công" options={locationSync.choices.map((item,index)=>({value:index,label:item.label}))} onChange={index=>locationSync.choose(locationSync.choices[index])}/>}
              {(!values?.latitude || !values?.longitude) && <p className={styles.mapHint}><InfoCircleOutlined /> Hãy chọn một điểm trên bản đồ hoặc sử dụng vị trí hiện tại.</p>}
              </section></div><div className={styles.timeTitle}><h3><CalendarOutlined/> Thời gian mong muốn</h3><p>Chọn khoảng thời gian thuận tiện để kỹ thuật viên đến kiểm tra.</p></div>
              <div className={styles.twoCols}><Form.Item name="serviceDate" label="Ngày mong muốn" rules={[{ required:true,message:'Vui lòng chọn ngày' }]}><Input type="date" min={new Date().toISOString().slice(0,10)} size="large" /></Form.Item><Form.Item name="timeSlot" label="Khung giờ mong muốn" rules={[{ required:true,message:'Vui lòng chọn khung giờ' }]}><Select size="large" placeholder="Chọn khung giờ" options={timeSlotOptions} /></Form.Item></div>
            </>}
            {step === 2 && <div className={styles.finalSummary}>
              <div className={styles.confirmGrid}>
              <section className={styles.summarySection} aria-labelledby="summary-device-title">
                <div className={styles.summaryHeading}><h2 id="summary-device-title"><ToolOutlined/> Thiết bị và sự cố</h2><Button type="text" icon={<EditOutlined/>} onClick={()=>setStep(0)}>Chỉnh sửa</Button></div>
                <div className={styles.summaryDevice}><span className={styles.summaryDeviceIcon}><HomeApplianceIcon kind={applianceKind(selectedDevice?.name??'' )} size={30}/></span><div><h3>{generatedTitle}</h3><span className={styles.summaryPriority}>{values?.priority==='URGENT'?'Cần sửa gấp':'Thông thường'}</span></div></div>
                <p className={styles.summaryDescription}>{values?.description}</p>
              </section>
              <section className={styles.summarySection} aria-labelledby="summary-address-title">
                <div className={styles.summaryHeading}><h2 id="summary-address-title"><EnvironmentOutlined/> Thông tin liên hệ</h2><Button type="text" icon={<EditOutlined/>} onClick={()=>setStep(1)}>Chỉnh sửa</Button></div>
                <dl className={styles.summaryDetails}><div><dt className={styles.srOnly}>Người liên hệ và số điện thoại</dt><dd>{values?.contactName}</dd><dd className={styles.summaryNote}>{values?.contactPhone}</dd></div><div><dt className={styles.srOnly}>Địa chỉ sửa chữa</dt><dd>{fullAddress}</dd>{values?.addressNote&&<dd className={styles.summaryNote}>Ghi chú: {values.addressNote}</dd>}</div></dl>
              </section>
              <section className={styles.summarySection} aria-labelledby="summary-time-title"><div className={styles.summaryHeading}><h2 id="summary-time-title"><CalendarOutlined/> Thời gian mong muốn</h2><Button type="text" icon={<EditOutlined/>} onClick={()=>setStep(1)}>Chỉnh sửa</Button></div><strong className={styles.confirmDate}>{values?.serviceDate?new Date(`${values.serviceDate}T00:00:00`).toLocaleDateString('vi-VN'):''}</strong><p className={styles.confirmTime}>{timeSlotOptions.find(item=>item.value===values?.timeSlot)?.label}</p></section>
              <section className={styles.summaryFee} aria-labelledby="summary-fee-title"><h2 id="summary-fee-title">Phí kiểm tra tại nhà</h2><strong>{Number(selectedDevice?.inspectionFee??0).toLocaleString('vi-VN')}đ</strong><span><InfoCircleOutlined/> Chưa cần thanh toán.</span></section>
              </div>
              {previewImages.length>0&&<section className={styles.confirmImages} aria-label="Hình ảnh sự cố đã chọn"><div><h2><PictureOutlined/> Hình ảnh sự cố</h2><span>{previewImages.length} ảnh đính kèm</span></div><div className={styles.summaryPhotos}>{previewImages.map((image,index)=><figure key={image.uid}><img src={image.url} alt={`Ảnh sự cố ${index+1}`}/></figure>)}</div></section>}
              <p className={styles.confirmPolicy}>Phí kiểm tra áp dụng khi kỹ thuật viên đã đến kiểm tra, kể cả khi bạn không tiếp tục sửa chữa. Nếu sửa chữa, phí được đối trừ theo báo giá.</p>
              <p className={styles.summaryFootnote}><SafetyCertificateOutlined/> Sau khi gửi, yêu cầu sẽ ở trạng thái chờ xử lý.</p>
            </div>}
          </Form>
          <div className={styles.actions}><span className={styles.stepCount}>Bước {step+1}/3</span>{step > 0 && <Button size="large" onClick={() => setStep(step - 1)}>Quay lại</Button>}<Button type="primary" size="large" loading={submitting} onClick={step === 2 ? submit : next}>{step === 2 ? 'Gửi yêu cầu' : 'Tiếp tục'} <ArrowRightOutlined/></Button></div>
        </section>
      </div>
    </main>
  </div>
}
