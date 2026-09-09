import { ArrowLeftOutlined, CheckCircleFilled, InfoCircleOutlined, SafetyCertificateOutlined, ToolOutlined } from '@ant-design/icons'
import { Alert, Button, Form, Input, message, Radio, Select, Spin, Steps } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { LocationPicker } from '../components/map/LocationPicker'
import { cityOptions, daNangDistricts, timeSlotOptions } from '../data/da-nang-locations'
import { useAuth } from '../features/auth/useAuth'
import { createServiceRequest, getDeviceTypes, getProblemTypes, type CreateServiceRequestInput, type DeviceType, type ProblemType } from '../features/service-request/service-request.api'
import styles from './CreateServiceRequestPage.module.scss'

type FormValues = Omit<CreateServiceRequestInput, 'preferredStartAt' | 'preferredEndAt'> & { serviceDate: string; timeSlot: string }
const stepFields: (keyof FormValues)[][] = [
  ['deviceTypeId', 'problemTypeId', 'title', 'description', 'priority'],
  ['contactName', 'contactPhone', 'addressLine', 'ward', 'district', 'city', 'latitude', 'longitude', 'serviceDate', 'timeSlot'],
]

export function CreateServiceRequestPage() {
  const { user } = useAuth(); const navigate = useNavigate(); const [form] = Form.useForm<FormValues>()
  const [step, setStep] = useState(0); const [devices, setDevices] = useState<DeviceType[]>([]); const [problems, setProblems] = useState<ProblemType[]>([])
  const [loadingCatalog, setLoadingCatalog] = useState(true); const [loadingProblems, setLoadingProblems] = useState(false); const [submitting, setSubmitting] = useState(false); const [createdCode, setCreatedCode] = useState<string>()
  // Theo dõi cả những trường đã tạm ẩn khi chuyển bước để trang xác nhận
  // luôn đọc được toàn bộ dữ liệu đã nhập.
  const values = Form.useWatch([], { form, preserve: true }) as FormValues | undefined
  const selectedDevice = useMemo(() => devices.find(item => item.id === values?.deviceTypeId), [devices, values?.deviceTypeId])
  const selectedProblem = useMemo(() => problems.find(item => item.id === values?.problemTypeId), [problems, values?.problemTypeId])
  const wards = useMemo(() => daNangDistricts.find(item => item.value === values?.district)?.wards ?? [], [values?.district])
  const fullAddress = [values?.addressLine, values?.ward, values?.district, values?.city].filter(Boolean).join(', ')

  useEffect(() => { getDeviceTypes().then(setDevices).catch(error => message.error(apiErrorMessage(error))).finally(() => setLoadingCatalog(false)) }, [])
  const selectDevice = async (id: string) => {
    form.setFieldsValue({ problemTypeId: undefined as unknown as string }); setProblems([]); setLoadingProblems(true)
    try { setProblems(await getProblemTypes(id)) } catch (error) { message.error(apiErrorMessage(error)) } finally { setLoadingProblems(false) }
  }
  const locate = () => {
    if (!navigator.geolocation) return message.warning('Trình duyệt không hỗ trợ định vị')
    navigator.geolocation.getCurrentPosition(
      position => { form.setFieldsValue({ latitude: Number(position.coords.latitude.toFixed(7)), longitude: Number(position.coords.longitude.toFixed(7)) }); message.success('Đã lấy vị trí hiện tại') },
      () => message.warning('Không thể lấy vị trí. Bạn có thể nhập tọa độ thủ công.'), { enableHighAccuracy: true, timeout: 10_000 },
    )
  }
  const selectDistrict = () => form.setFieldValue('ward', undefined)
  const next = async () => { await form.validateFields(stepFields[step]); setStep(current => current + 1); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const submit = async () => {
    try {
      // Các trường của bước 1–2 đang unmount ở màn hình xác nhận nhưng vẫn
      // được Ant Form lưu lại nhờ `preserve`. Lấy toàn bộ store thay vì chỉ
      // lấy các field đang hiển thị ở bước 3.
      const data = form.getFieldsValue(true) as FormValues
      if (!data.serviceDate || !data.timeSlot) {
        message.warning('Vui lòng quay lại và chọn ngày cùng khung giờ mong muốn')
        return
      }
      setSubmitting(true)
      const [startTime, endTime] = data.timeSlot.split('-')
      if (!startTime || !endTime) throw new Error('Khung giờ không hợp lệ')
      const { serviceDate: _serviceDate, timeSlot: _timeSlot, ...requestData } = data
      const created = await createServiceRequest({ ...requestData, latitude: Number(data.latitude), longitude: Number(data.longitude), preferredStartAt: new Date(`${data.serviceDate}T${startTime}:00`).toISOString(), preferredEndAt: new Date(`${data.serviceDate}T${endTime}:00`).toISOString() })
      setCreatedCode(created.code); setStep(3)
    } catch (error) { if (!(error && typeof error === 'object' && 'errorFields' in error)) message.error(apiErrorMessage(error)) } finally { setSubmitting(false) }
  }
  if (loadingCatalog) return <div className={styles.loading}><Spin size="large" tip="Đang tải danh mục dịch vụ"><div /></Spin></div>

  return <div className={styles.page}>
    <header><div className={styles.headerInner}><a href="/app" className={styles.brand}><span><ToolOutlined /></span><b>FixLink</b></a><button onClick={() => navigate('/app')}><ArrowLeftOutlined /> Về tổng quan</button></div></header>
    <main>
      <div className={styles.intro}><span>TẠO YÊU CẦU MỚI</span><h1>Thiết bị của bạn đang gặp vấn đề gì?</h1><p>Cung cấp thông tin để FixLink tìm kỹ thuật viên phù hợp nhất.</p></div>
      <Steps className={styles.steps} current={step} items={[{ title: 'Mô tả sự cố' }, { title: 'Địa chỉ & thời gian' }, { title: 'Xác nhận' }]} />
      <div className={styles.layout}>
        <section className={styles.formCard}>
          {step === 3 ? <div className={styles.success}><CheckCircleFilled /><h2>Đã tiếp nhận yêu cầu!</h2><p>Mã yêu cầu của bạn là <strong>{createdCode}</strong>. FixLink đã sẵn sàng tìm kỹ thuật viên phù hợp.</p><Button type="primary" size="large" onClick={() => navigate('/app')}>Về trang tổng quan</Button></div> :
          <Form form={form} layout="vertical" requiredMark="optional" initialValues={{ priority: 'NORMAL', contactName: user?.fullName, city: 'Đà Nẵng' }}>
            {step === 0 && <>
              <div className={styles.formTitle}><h2>Thông tin sự cố</h2><p>Chọn đúng loại thiết bị giúp kết quả ghép kỹ thuật viên chính xác hơn.</p></div>
              <Form.Item name="deviceTypeId" label="Loại thiết bị" rules={[{ required:true,message:'Vui lòng chọn loại thiết bị' }]}><Select size="large" placeholder="Chọn thiết bị cần sửa" options={devices.map(item => ({ value:item.id,label:item.name }))} onChange={selectDevice} /></Form.Item>
              <Form.Item name="problemTypeId" label="Loại sự cố" rules={[{ required:true,message:'Vui lòng chọn loại sự cố' }]}><Select size="large" loading={loadingProblems} disabled={!values?.deviceTypeId} placeholder={values?.deviceTypeId ? 'Chọn sự cố đang gặp' : 'Hãy chọn thiết bị trước'} options={problems.map(item => ({ value:item.id,label:item.name }))} /></Form.Item>
              <Form.Item name="title" label="Tiêu đề yêu cầu" rules={[{ required:true,min:5,max:200,message:'Tiêu đề cần từ 5 đến 200 ký tự' }]}><Input size="large" placeholder="Ví dụ: Máy lạnh không làm lạnh" /></Form.Item>
              <Form.Item name="description" label="Mô tả chi tiết" rules={[{ required:true,min:10,max:5000,message:'Mô tả cần ít nhất 10 ký tự' }]}><Input.TextArea rows={5} showCount maxLength={5000} placeholder="Mô tả dấu hiệu, thời điểm xảy ra và tình trạng hiện tại..." /></Form.Item>
              <Form.Item name="priority" label="Mức độ cần hỗ trợ"><Radio.Group><Radio.Button value="NORMAL">Thông thường</Radio.Button><Radio.Button value="URGENT">Cần sửa gấp</Radio.Button></Radio.Group></Form.Item>
            </>}
            {step === 1 && <>
              <div className={styles.formTitle}><h2>Địa chỉ sửa chữa</h2><p>Thông tin này được sử dụng để tìm kỹ thuật viên phù hợp và sắp xếp lịch sửa chữa.</p></div>
              <div className={styles.twoCols}><Form.Item name="contactName" label="Người liên hệ" rules={[{ required:true,min:2,message:'Vui lòng nhập tên người liên hệ' }]}><Input size="large" /></Form.Item><Form.Item name="contactPhone" label="Số điện thoại" rules={[{ required:true,pattern:/^(?:\+84|0)(?:3|5|7|8|9)\d{8}$/,message:'Số điện thoại không hợp lệ' }]}><Input size="large" placeholder="09xxxxxxxx" /></Form.Item></div>
              <div className={styles.twoCols}><Form.Item name="city" label="Tỉnh/Thành phố" rules={[{ required:true,message:'Vui lòng chọn tỉnh/thành phố' }]}><Select size="large" options={cityOptions} /></Form.Item><Form.Item name="district" label="Quận/Huyện" rules={[{ required:true,message:'Vui lòng chọn quận/huyện' }]}><Select size="large" placeholder="Chọn quận/huyện" options={daNangDistricts} onChange={selectDistrict} /></Form.Item></div>
              <div className={styles.twoCols}><Form.Item name="ward" label="Phường/Xã" rules={[{ required:true,message:'Vui lòng chọn phường/xã' }]}><Select size="large" disabled={!values?.district} placeholder="Chọn phường/xã" options={wards} /></Form.Item><Form.Item name="addressLine" label="Số nhà, tên đường" rules={[{ required:true,min:5,message:'Vui lòng nhập địa chỉ cụ thể' }]}><Input size="large" placeholder="Ví dụ: 102 Tô Hữu" /></Form.Item></div>
              <div className={styles.mapLabel}><b>Vị trí trên bản đồ</b><span>Bấm vào bản đồ để đặt đúng vị trí sửa chữa</span></div>
              <Form.Item className={styles.hiddenCoordinate} name="latitude" rules={[{ required:true,message:'Vui lòng chọn vị trí trên bản đồ' }]}><Input /></Form.Item><Form.Item className={styles.hiddenCoordinate} name="longitude" rules={[{ required:true,message:'Vui lòng chọn vị trí trên bản đồ' }]}><Input /></Form.Item>
              <LocationPicker latitude={values?.latitude} longitude={values?.longitude} address={fullAddress} onLocate={locate} onChange={(latitude,longitude) => form.setFieldsValue({ latitude,longitude })} />
              {(!values?.latitude || !values?.longitude) && <p className={styles.mapHint}><InfoCircleOutlined /> Hãy chọn một điểm trên bản đồ hoặc sử dụng vị trí hiện tại.</p>}
              <div className={styles.timeTitle}><h3>Thời gian mong muốn</h3><p>Chọn khoảng thời gian thuận tiện để kỹ thuật viên đến kiểm tra.</p></div>
              <div className={styles.twoCols}><Form.Item name="serviceDate" label="Ngày mong muốn" rules={[{ required:true,message:'Vui lòng chọn ngày' }]}><Input type="date" min={new Date().toISOString().slice(0,10)} size="large" /></Form.Item><Form.Item name="timeSlot" label="Khung giờ mong muốn" rules={[{ required:true,message:'Vui lòng chọn khung giờ' }]}><Select size="large" placeholder="Chọn khung giờ" options={timeSlotOptions} /></Form.Item></div>
            </>}
            {step === 2 && <><div className={styles.formTitle}><h2>Kiểm tra yêu cầu</h2><p>Xác nhận thông tin trước khi gửi đến hệ thống.</p></div><div className={styles.review}>
              <div><small>DỊCH VỤ</small><strong>{selectedDevice?.name}</strong><p>{selectedProblem?.name}</p></div><div><small>MỨC ĐỘ</small><strong>{values?.priority === 'URGENT' ? 'Cần sửa gấp' : 'Thông thường'}</strong></div>
              <div className={styles.wide}><small>MÔ TẢ</small><strong>{values?.title}</strong><p>{values?.description}</p></div><div className={styles.wide}><small>ĐỊA CHỈ</small><strong>{values?.addressLine}</strong><p>{[values?.ward,values?.district,values?.city].filter(Boolean).join(', ')}</p></div>
              <div><small>NGƯỜI LIÊN HỆ</small><strong>{values?.contactName}</strong><p>{values?.contactPhone}</p></div><div><small>THỜI GIAN</small><strong>{values?.serviceDate ? new Date(`${values.serviceDate}T00:00:00`).toLocaleDateString('vi-VN') : ''}</strong><p>{timeSlotOptions.find(item => item.value === values?.timeSlot)?.label}</p></div>
            </div><Alert type="warning" showIcon icon={<InfoCircleOutlined />} message="Yêu cầu sẽ ở trạng thái chờ xử lý. Bạn chưa phải thanh toán ở bước này." /></>}
          </Form>}
          {step < 3 && <div className={styles.actions}>{step > 0 && <Button size="large" onClick={() => setStep(step - 1)}>Quay lại</Button>}<Button type="primary" size="large" loading={submitting} onClick={step === 2 ? submit : next}>{step === 2 ? 'Gửi yêu cầu' : 'Tiếp tục'}</Button></div>}
        </section>
        {step < 3 && <aside><h3>FixLink sẽ làm gì tiếp theo?</h3><ol><li><span>1</span><p><b>Phân tích yêu cầu</b><small>Xác định kỹ năng sửa chữa cần thiết</small></p></li><li><span>2</span><p><b>Tìm và xếp hạng kỹ thuật viên</b><small>Chuyên môn, khoảng cách, lịch trống, đánh giá và khối lượng công việc</small></p></li><li><span>3</span><p><b>Đề xuất phù hợp</b><small>Bạn xem lý do và lựa chọn kỹ thuật viên</small></p></li></ol><div><SafetyCertificateOutlined /> Thông tin của bạn được bảo vệ</div></aside>}
      </div>
    </main>
  </div>
}
