import {CheckCircleOutlined,ContainerOutlined,HistoryOutlined,InfoCircleOutlined,LoadingOutlined,ReloadOutlined,SettingOutlined} from '@ant-design/icons';
import {Alert,App,Button,Checkbox,Drawer,Form,Input,InputNumber,Select,Space,Spin,Switch,Table,Tabs,Progress,Tag} from 'antd';
import {useEffect,useRef,useState} from 'react';
import {AdminLayout} from '../components/AdminLayout';
import {apiErrorMessage} from '../api/http';
import {getAdminAiDetail,getAdminAiList,getAdminAiOverview,getAdminAiSettings,updateAdminAiSettings,type AiDetail,type AiList,type AiOverview,type AiSettings,type AiSettingsChange,type AiSummary} from '../features/admin/incident-ai-admin.api';
import styles from './AdminAiPage.module.scss';
const labels:Record<string,{text:string;color:string}>={RESERVED:{text:'Đã tiếp nhận',color:'default'},RUNNING:{text:'Đang phân tích',color:'processing'},SUCCEEDED:{text:'Thành công',color:'success'},FAILED:{text:'Không thành công',color:'error'},EXPIRED:{text:'Hết hạn xử lý',color:'warning'}};
type FormValues=Omit<AiSettingsChange,'expectedVersion'>;
const modelLabel=(value:string)=>value.replace(/^gemini-/i,'Gemini ').replace(/-flash-lite/,' Flash-Lite').replace(/-flash/,' Flash');
export function AdminAiPage(){
 const {message}=App.useApp(),[form]=Form.useForm<FormValues>();
 const [settings,setSettings]=useState<AiSettings>(),[overview,setOverview]=useState<AiOverview>(),[list,setList]=useState<AiList>(),[page,setPage]=useState(1),[filter,setFilter]=useState<string>(),[refresh,setRefresh]=useState(0);
 const [loading,setLoading]=useState(true),[listLoading,setListLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[listError,setListError]=useState(''),[detail,setDetail]=useState<AiDetail>(),[drawer,setDrawer]=useState(false),[detailLoading,setDetailLoading]=useState(false);
 const [tab,setTab]=useState('settings');
 const detailVersion=useRef(0);
 useEffect(()=>{const c=new AbortController();void Promise.all([getAdminAiSettings(c.signal),getAdminAiOverview(c.signal)]).then(([config,summary])=>{if(c.signal.aborted)return;setSettings(config);setOverview(summary);form.setFieldsValue({...config,reason:''});}).catch(e=>{if(!c.signal.aborted)setError(apiErrorMessage(e));}).finally(()=>{if(!c.signal.aborted)setLoading(false);});return()=>c.abort();},[refresh,form]);
 useEffect(()=>{const c=new AbortController();void getAdminAiList({page,pageSize:10,...(filter?{status:filter}:{})},c.signal).then(data=>{if(!c.signal.aborted)setList(data);}).catch(e=>{if(!c.signal.aborted)setListError(apiErrorMessage(e));}).finally(()=>{if(!c.signal.aborted)setListLoading(false);});return()=>c.abort();},[page,filter,refresh]);
 const reload=()=>{setLoading(true);setListLoading(true);setError('');setListError('');setRefresh(v=>v+1);};
 const save=async(values:FormValues)=>{if(!settings)return;setSaving(true);try{const next=await updateAdminAiSettings({...values,expectedVersion:settings.version});setSettings(next);form.setFieldsValue({...next,reason:''});void message.success('Đã lưu cấu hình và lịch sử thay đổi.');reload();}catch(e){void message.error(apiErrorMessage(e));}finally{setSaving(false);}};
 const open=async(id:string)=>{const version=++detailVersion.current;setDrawer(true);setDetail(undefined);setDetailLoading(true);try{const next=await getAdminAiDetail(id);if(version===detailVersion.current)setDetail(next);}catch(e){if(version===detailVersion.current)void message.error(apiErrorMessage(e));}finally{if(version===detailVersion.current)setDetailLoading(false);}};
 const used=overview?.used??0;
 const dailyLimit=overview?.globalDailyLimit??0;
 const remaining=Math.max(0,dailyLimit-used);
 const percent=Number(Math.min(100,used/Math.max(1,dailyLimit)*100).toFixed(2));

 return <AdminLayout active="ai">
  <div className={styles.title}><div><h1>Quản lý hỗ trợ AI</h1><p>Giám sát và cấu hình trợ lý AI FixLink.</p></div><Button icon={<ReloadOutlined/>} disabled={loading||saving} onClick={reload}>Làm mới</Button></div>
  {error&&<Alert type="warning" showIcon message="Chưa mở được quản lý AI" description={error}/>}
  {loading?<div className={styles.loading}><Spin/></div>:settings&&<div className={styles.content}>
   <section className={styles.modelBar} aria-label="Model AI đang sử dụng">
    <span className={styles.modelIcon}><svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m10 3 2.2 6.8L19 12l-6.8 2.2L10 21l-2.2-6.8L1 12l6.8-2.2L10 3Z"/><path d="m19 2 .9 2.1L22 5l-2.1.9L19 8l-.9-2.1L16 5l2.1-.9L19 2Z"/></svg></span>
    <div className={styles.modelName}><b title={settings.model}>{modelLabel(settings.model)}</b><p>{settings.freeTierConfirmed?'Free Tier · Không liên kết billing':'Free Tier · Chờ xác nhận project'}</p></div>
    <span className={settings.enabled?styles.enabled:styles.disabled}><i aria-hidden="true"/>{settings.enabled?'AI đang bật':'AI đang tắt'}</span>
   </section>
   <section className={styles.usage} aria-label="Hạn mức nội bộ FixLink">
    <div className={styles.summary}>
     <div><span><ContainerOutlined/> Đã sử dụng</span><strong>{used}<small> / {dailyLimit}</small></strong></div>
     <div><span><CheckCircleOutlined/> Thành công</span><strong className={styles.success}>{overview?.statusCounts.SUCCEEDED??0}</strong></div>
     <div><span><LoadingOutlined/> Đang xử lý</span><strong>{overview?.active??0}</strong></div>
    </div>
    <div className={styles.quota}><div><b>Hạn mức hôm nay</b><span>Còn {remaining} lượt</span></div><Progress percent={percent} showInfo={false} strokeColor={used>=(dailyLimit||1)?'#b58a36':'#397253'} size="small"/><div className={styles.reset}><span>Hạn mức nội bộ tính theo UTC · Đặt lại lúc 07:00 giờ Việt Nam (UTC+7)</span><span>{percent.toLocaleString('vi-VN',{maximumFractionDigits:2})}%</span></div></div>
   </section>
   <Tabs className={styles.tabs} activeKey={tab} onChange={setTab} items={[{key:'settings',label:<><SettingOutlined/> Cấu hình AI</>},{key:'history',label:<><HistoryOutlined/> Lịch sử phân tích</>}]}/>
   <div hidden={tab!=='settings'}>
    <section className={styles.card} aria-labelledby="ai-settings-title"><h2 id="ai-settings-title">Cấu hình AI</h2>
     <Form form={form} layout="vertical" onFinish={values=>void save(values)} disabled={saving}>
      <div className={styles.enableRow}><div><b id="ai-enable-label">Cho phép phân tích mới</b><p>Bật hoặc tắt trợ lý AI cho khách hàng.</p></div><Form.Item name="enabled" valuePropName="checked" noStyle><Switch aria-labelledby="ai-enable-label" disabled={!settings.configured}/></Form.Item></div>
      <Form.Item className={styles.confirmation} name="freeTierConfirmed" valuePropName="checked"><Checkbox>Xác nhận project sử dụng Free Tier, chưa liên kết billing.</Checkbox></Form.Item>
      <div className={styles.limits}><h3>Giới hạn sử dụng</h3><div className={styles.fields}>
       <Form.Item name="userDailyLimit" label="Lượt mỗi khách / ngày" rules={[{required:true}]}><InputNumber min={1} max={100} style={{width:'100%'}}/></Form.Item>
       <Form.Item name="userMinuteLimit" label="Lượt mỗi khách / phút" rules={[{required:true}]}><InputNumber min={1} max={10} style={{width:'100%'}}/></Form.Item>
       <Form.Item name="globalDailyLimit" label="Toàn hệ thống / ngày" rules={[{required:true}]}><InputNumber min={1} max={1000} style={{width:'100%'}}/></Form.Item>
       <Form.Item name="globalConcurrency" label="Số lượt xử lý đồng thời" rules={[{required:true}]}><InputNumber min={1} max={2} style={{width:'100%'}}/></Form.Item>
      </div></div>
      <Form.Item className={styles.reason} name="reason" label="Lý do thay đổi" rules={[{required:true,message:'Nhập lý do thay đổi.'},{min:5,max:300,message:'Nhập từ 5 đến 300 ký tự.'}]}><Input.TextArea rows={2} maxLength={300} placeholder="Nhập lý do điều chỉnh cấu hình..."/></Form.Item>
      <div className={styles.formFooter}><details className={styles.policy}><summary><InfoCircleOutlined/> Thay đổi hạn mức không xóa lượt đã sử dụng.</summary><p>Hạn mức ngày tính theo UTC. Tắt AI chỉ chặn phân tích mới, không hủy lượt đang xử lý. Không tự chuyển model dự phòng hoặc nâng cấp trả phí.</p></details><Button type="primary" htmlType="submit" loading={saving}>{settings.configured?'Lưu cấu hình':'Khởi tạo cấu hình tắt'}</Button></div>
     </Form>
    </section>
   </div>
   <div hidden={tab!=='history'}>
    <section className={styles.card}><div className={styles.historyHeading}><h2>Lịch sử phân tích</h2><Select aria-label="Lọc trạng thái phân tích" allowClear placeholder="Tất cả trạng thái" value={filter} onChange={value=>{setListLoading(true);setListError('');setFilter(value);setPage(1);}} options={Object.entries(labels).map(([value,label])=>({value,label:label.text}))}/></div>
     {listError&&<Alert type="warning" message={listError} style={{marginBottom:12}}/>}
     <Table<AiSummary> className={styles.historyTable} rowKey="id" size="small" loading={listLoading} dataSource={list?.items??[]} scroll={{x:650}} pagination={{current:page,pageSize:10,total:list?.total??0,showSizeChanger:false,onChange:value=>{setListLoading(true);setListError('');setPage(value);}}} locale={{emptyText:'Chưa có lượt phân tích phù hợp.'}} columns={[
      {title:'Thời gian',dataIndex:'createdAt',render:(value:string)=>new Date(value).toLocaleString('vi-VN')},
      {title:'Khách hàng',dataIndex:'customerId',render:(value:string)=>`#${value}`},
      {title:'Trạng thái',dataIndex:'status',render:(value:string)=><Tag color={labels[value]?.color}>{labels[value]?.text??value}</Tag>},
      {title:'Thao tác',render:(_value:unknown,row:AiSummary)=><Button size="small" onClick={()=>void open(row.id)}>Chi tiết</Button>},
     ]}/>
    </section>
   </div>
  </div>}
 <Drawer title="Chi tiết lượt phân tích" open={drawer} onClose={()=>setDrawer(false)} size="large"><div className={styles.detail}>{detailLoading?<Spin/>:detail?<>
  <Space wrap><Tag color={labels[detail.status]?.color}>{labels[detail.status]?.text}</Tag><Tag>{detail.model}</Tag></Space><p className={styles.meta}>Mã: {detail.id}<br/>Khách hàng: #{detail.customerId}<br/>Thời gian: {new Date(detail.createdAt).toLocaleString('vi-VN')}<br/>Phiên bản cấu hình: {detail.settingsVersion}</p>
  {detail.contentExpired?<Alert type="info" message="Nội dung phân tích đã hết hạn lưu hiển thị."/>:<><h3>Mô tả của khách</h3><p>{detail.description??'Không có'}</p>{!!detail.observations?.length&&<><h3>Dấu hiệu ghi nhận</h3><ul>{detail.observations.map((text,index)=><li key={index}>{text}</li>)}</ul></>}{detail.suggestions?.map(item=><section key={item.problemTypeId}><h3>{item.name}</h3><p>{item.explanation}</p></section>)}{!!detail.questions?.length&&<><h3>Câu hỏi bổ sung</h3><ul>{detail.questions.map((text,index)=><li key={index}>{text}</li>)}</ul></>}{detail.limitation&&<Alert type="info" message={detail.limitation}/>}</>}
  {detail.errorCode&&<Alert type="warning" message="Lượt phân tích chưa thành công" description={detail.errorCode}/>}
 </>:<Alert type="info" message="Không có dữ liệu chi tiết để hiển thị."/>}</div></Drawer>
 </AdminLayout>;
}
