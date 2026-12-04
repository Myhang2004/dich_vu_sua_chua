import { ArrowLeftOutlined, LockOutlined, MailOutlined, PhoneOutlined, UserOutlined } from '@ant-design/icons'
import { App, Button, Checkbox, Form, Input, InputNumber, Segmented, Select, Steps } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { AuthShell } from '../components/auth/AuthShell'
import { GoogleSignIn } from '../components/auth/GoogleSignIn'
import { LocationPicker } from '../components/map/LocationPicker'
import { cityOptions, daNangDistricts } from '../data/da-nang-locations'
import { DA_NANG_LOCATION_ERROR, isWithinDaNang } from '../data/da-nang-location-bounds'
import { listRegistrationSkills, type RegistrationInput } from '../features/auth/auth.api'
import { useAuth } from '../features/auth/useAuth'
import styles from './AuthPages.module.scss'

const dayOptions=[{label:'T2',value:1},{label:'T3',value:2},{label:'T4',value:3},{label:'T5',value:4},{label:'T6',value:5},{label:'T7',value:6},{label:'CN',value:0}]
const timeOptions=Array.from({length:15},(_,index)=>{const hour=String(index+6).padStart(2,'0');return{label:`${hour}:00`,value:`${hour}:00`}})
const accountFields=['fullName','email','phone','password','passwordConfirmation']

export function RegisterPage(){
 const{user,signUp}=useAuth();const{message}=App.useApp();const navigate=useNavigate();const[form]=Form.useForm<RegistrationInput>()
 const[accountType,setAccountType]=useState<'CUSTOMER'|'TECHNICIAN'>('CUSTOMER');const[step,setStep]=useState(0);const[skills,setSkills]=useState<Array<{id:string;name:string}>>([]);const[submitting,setSubmitting]=useState(false)
 const district=Form.useWatch('baseDistrict',form);const latitude=Form.useWatch('baseLatitude',form);const longitude=Form.useWatch('baseLongitude',form);const addressLine=Form.useWatch('baseAddressLine',form);const ward=Form.useWatch('baseWard',form);const city=Form.useWatch('baseCity',form)
 const wards=useMemo(()=>daNangDistricts.find(item=>item.value===district)?.wards??[],[district]);const address=[addressLine,ward,district,city].filter(Boolean).join(', ')
 useEffect(()=>{if(accountType==='TECHNICIAN'&&skills.length===0)void listRegistrationSkills().then(setSkills).catch(error=>message.error(apiErrorMessage(error)))},[accountType,message,skills.length])
 if(user)return <Navigate to="/app" replace/>
 const changeType=(value:string|number)=>{const next=value as 'CUSTOMER'|'TECHNICIAN';setAccountType(next);setStep(0);form.setFieldValue('accountType',next)}
 const next=async()=>{try{await form.validateFields(accountFields);setStep(1)}catch{/* Ant Design hiển thị lỗi tại trường */}}
 const locate=()=>{if(!navigator.geolocation)return message.error('Trình duyệt không hỗ trợ định vị');navigator.geolocation.getCurrentPosition(position=>{const lat=Number(position.coords.latitude.toFixed(7));const lng=Number(position.coords.longitude.toFixed(7));if(!isWithinDaNang(lat,lng))return message.error(DA_NANG_LOCATION_ERROR);form.setFieldsValue({baseLatitude:lat,baseLongitude:lng})},()=>message.error('Không thể lấy vị trí hiện tại. Bạn có thể chọn trực tiếp trên bản đồ.'))}
 const setPosition=(lat:number,lng:number)=>{if(!isWithinDaNang(lat,lng))return message.error(DA_NANG_LOCATION_ERROR);form.setFieldsValue({baseLatitude:lat,baseLongitude:lng})}
 const submit=async(values:RegistrationInput)=>{if(accountType==='TECHNICIAN'&&step===0)return void next();const allValues=accountType==='TECHNICIAN'?form.getFieldsValue(true):values;setSubmitting(true);try{await signUp({...allValues,accountType} as RegistrationInput);message.success(accountType==='TECHNICIAN'?'Hồ sơ KTV đã được gửi':'Tạo tài khoản thành công');navigate('/app',{replace:true})}catch(error){message.error(apiErrorMessage(error))}finally{setSubmitting(false)}}
 const accountForm=<><Form.Item label="Họ và tên" name="fullName" rules={[{required:true,min:2,message:'Họ tên cần ít nhất 2 ký tự'}]}><Input prefix={<UserOutlined/>} placeholder="Nguyễn Văn An" autoComplete="name"/></Form.Item><div className={styles.twoColumns}><Form.Item label="Email" name="email" rules={[{required:true,type:'email',message:'Email không hợp lệ'}]}><Input prefix={<MailOutlined/>} placeholder="ban@gmail.com" autoComplete="email"/></Form.Item><Form.Item label="Số điện thoại" name="phone" rules={[{pattern:/^(?:\+84|0)(?:3|5|7|8|9)\d{8}$/,message:'Số điện thoại không hợp lệ'}]}><Input prefix={<PhoneOutlined/>} placeholder="0912345678" autoComplete="tel"/></Form.Item></div><Form.Item label="Mật khẩu" name="password" extra="Ít nhất 12 ký tự" rules={[{required:true,min:12,message:'Mật khẩu cần ít nhất 12 ký tự'}]}><Input.Password prefix={<LockOutlined/>} autoComplete="new-password"/></Form.Item><Form.Item label="Xác nhận mật khẩu" name="passwordConfirmation" dependencies={['password']} rules={[{required:true,message:'Vui lòng xác nhận mật khẩu'},({getFieldValue})=>({validator(_,value){return!value||getFieldValue('password')===value?Promise.resolve():Promise.reject(new Error('Mật khẩu xác nhận không khớp'))}})]}><Input.Password prefix={<LockOutlined/>} autoComplete="new-password"/></Form.Item></>
 return <AuthShell title="Tạo tài khoản" subtitle={accountType==='TECHNICIAN'?'Đăng ký hồ sơ kỹ thuật viên để tham gia FixLink.':'Bắt đầu đặt dịch vụ sửa chữa tại nhà chỉ trong vài phút.'}>
  <Segmented block value={accountType} onChange={changeType} options={[{label:'Khách hàng',value:'CUSTOMER'},{label:'Kỹ thuật viên',value:'TECHNICIAN'}]} className={styles.accountType}/>
  {accountType==='TECHNICIAN'&&<Steps size="small" current={step} items={[{title:'Tài khoản'},{title:'Hồ sơ KTV'}]} className={styles.registrationSteps}/>}
  <Form<RegistrationInput> form={form} layout="vertical" requiredMark={false} onFinish={submit} size="large" initialValues={{accountType:'CUSTOMER',experienceYears:0,serviceRadiusKm:20,baseCity:'Đà Nẵng',workingDays:[1,2,3,4,5,6],workStartTime:'08:00',workEndTime:'18:00'}}>
   <Form.Item name="accountType" hidden><Input/></Form.Item>
   {(accountType==='CUSTOMER'||step===0)&&accountForm}
   {accountType==='TECHNICIAN'&&step===1&&<>
    <Form.Item label="Giới thiệu chuyên môn" name="bio"><Input.TextArea rows={3} maxLength={5000} placeholder="Kinh nghiệm và lĩnh vực sửa chữa của bạn"/></Form.Item>
    <div className={styles.twoColumns}><Form.Item label="Số năm kinh nghiệm" name="experienceYears" rules={[{required:true}]}><InputNumber min={0} max={60} style={{width:'100%'}}/></Form.Item><Form.Item label="Bán kính phục vụ" name="serviceRadiusKm" rules={[{required:true}]}><InputNumber min={1} max={100} addonAfter="km" style={{width:'100%'}}/></Form.Item></div>
    <Form.Item label="Kỹ năng đăng ký" name="skillIds" rules={[{required:true,message:'Chọn ít nhất một kỹ năng'}]}><Select mode="multiple" placeholder="Chọn kỹ năng sửa chữa" options={skills.map(skill=>({value:skill.id,label:skill.name}))}/></Form.Item>
    <Form.Item label="Ngày làm việc" name="workingDays" rules={[{required:true,message:'Chọn ít nhất một ngày'}]}><Checkbox.Group options={dayOptions}/></Form.Item>
    <div className={styles.twoColumns}><Form.Item label="Bắt đầu" name="workStartTime" rules={[{required:true}]}><Select options={timeOptions}/></Form.Item><Form.Item label="Kết thúc" name="workEndTime" rules={[{required:true}]}><Select options={timeOptions}/></Form.Item></div>
    <h3 className={styles.subheading}>Khu vực hoạt động</h3><div className={styles.twoColumns}><Form.Item label="Tỉnh/Thành phố" name="baseCity" rules={[{required:true}]}><Select options={cityOptions}/></Form.Item><Form.Item label="Quận/Huyện" name="baseDistrict" rules={[{required:true,message:'Chọn quận/huyện'}]}><Select options={daNangDistricts.map(item=>({value:item.value,label:item.label}))} onChange={()=>form.setFieldValue('baseWard',undefined)}/></Form.Item></div>
    <div className={styles.twoColumns}><Form.Item label="Phường/Xã" name="baseWard" rules={[{required:true,message:'Chọn phường/xã'}]}><Select disabled={!district} options={wards}/></Form.Item><Form.Item label="Địa chỉ hoạt động chính" name="baseAddressLine" rules={[{required:true,min:2,message:'Nhập địa chỉ hoạt động'}]}><Input placeholder="Số nhà, tên đường"/></Form.Item></div>
    <Form.Item name="baseLatitude" hidden rules={[{required:true,message:'Chọn vị trí trên bản đồ'}]}><InputNumber/></Form.Item><Form.Item name="baseLongitude" hidden rules={[{required:true,message:'Chọn vị trí trên bản đồ'}]}><InputNumber/></Form.Item>
    <LocationPicker latitude={latitude} longitude={longitude} address={address} onChange={setPosition} onLocate={locate}/>{latitude===undefined&&<p className={styles.locationError}>Hãy chọn một điểm trên bản đồ hoặc sử dụng vị trí hiện tại.</p>}
   </>}
   <div className={styles.formActions}>{accountType==='TECHNICIAN'&&step===1&&<Button icon={<ArrowLeftOutlined/>} onClick={()=>setStep(0)}>Quay lại</Button>}<Button type="primary" htmlType="submit" loading={submitting} className={styles.submit}>{accountType==='CUSTOMER'?'Tạo tài khoản':step===0?'Tiếp tục':'Gửi hồ sơ đăng ký KTV'}</Button></div>
  </Form>{accountType==='CUSTOMER'&&<GoogleSignIn disabled={submitting}/>}<p className={styles.switch}>Đã có tài khoản? <Link to="/login">Đăng nhập</Link></p>
 </AuthShell>
}
