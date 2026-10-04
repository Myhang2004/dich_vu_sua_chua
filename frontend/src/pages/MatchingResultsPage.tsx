import { ArrowLeftOutlined, CalendarOutlined, CheckCircleFilled, EnvironmentOutlined, InfoCircleOutlined, StarFilled, ToolOutlined, UserOutlined } from '@ant-design/icons'
import { Avatar, Button, Collapse, Modal, Progress, Spin, Tag, message } from 'antd'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { createBooking } from '../features/booking/booking.api'
import { getMatchingResults, type MatchingResult, type TechnicianMatch } from '../features/matching/matching.api'
import { getServiceRequest, type ServiceRequest } from '../features/service-request/service-request.api'
import styles from './MatchingResultsPage.module.scss'

const scoreParts = (match: TechnicianMatch) => [
  ['Kỹ năng phù hợp', match.skillScore, 40], ['Khoảng cách', match.distanceScore, 25], ['Lịch trống', match.availabilityScore, 20],
  ['Đánh giá', match.ratingScore, 10], ['Khối lượng công việc', match.workloadScore, 5],
] as const

export function MatchingResultsPage() {
  const { id } = useParams(); const navigate = useNavigate(); const [result,setResult] = useState<MatchingResult>(); const [request,setRequest] = useState<ServiceRequest>(); const [loading,setLoading] = useState(true); const [selected,setSelected] = useState<TechnicianMatch>(); const [submitting,setSubmitting] = useState(false)
  useEffect(() => { if (!id) return; Promise.all([getMatchingResults(id), getServiceRequest(id)]).then(([matches,serviceRequest]) => { setResult(matches); setRequest(serviceRequest) }).catch(error => message.error(apiErrorMessage(error))).finally(() => setLoading(false)) }, [id])
  const chooseTechnician = async () => { if (!id || !selected) return; try { setSubmitting(true); const booking = await createBooking(id, selected.id); message.success('Đã gửi đề nghị đặt lịch đến kỹ thuật viên'); navigate(`/bookings/${booking.id}`, { replace: true }) } catch(error) { message.error(apiErrorMessage(error)) } finally { setSubmitting(false) } }
  const formatSlot = () => { if (!request) return ''; const start = new Date(request.preferredStartAt); const end = new Date(request.preferredEndAt); return `${start.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})}–${end.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})} ngày ${start.toLocaleDateString('vi-VN')}` }
  if (loading) return <div className={styles.loading}><Spin size="large" tip="Đang tải kết quả xếp hạng"><div /></Spin></div>
  return <div className={styles.page}>
    <header><div><a href="/app" className={styles.brand}><span><ToolOutlined /></span><b>FixLink</b></a><button onClick={() => navigate('/app')}><ArrowLeftOutlined /> Về tổng quan</button></div></header>
    <main><div className={styles.intro}><Tag color="green">MATCHING HOÀN TẤT</Tag><h1>Kỹ thuật viên phù hợp với bạn</h1><p>Kết quả được xếp hạng minh bạch theo năm tiêu chí của FixLink.</p></div>
      {!result?.matches.length ? <section className={styles.empty}><InfoCircleOutlined /><h2>Chưa tìm thấy kỹ thuật viên phù hợp</h2><p>Hiện chưa có kỹ thuật viên đáp ứng đủ kỹ năng, vị trí và khung giờ bạn chọn.</p><Button onClick={() => navigate('/app')}>Về tổng quan</Button></section> : <>
        <div className={styles.summary}><CheckCircleFilled /><span>Đã tìm thấy <b>{result.matches.length} kỹ thuật viên</b> đáp ứng yêu cầu</span><small>Tiêu chí xếp hạng của FixLink</small></div>
        <section className={styles.results}>{result.matches.map(match => <article key={match.id} className={match.rankPosition === 1 ? styles.best : ''}>
          {match.rankPosition === 1 && <span className={styles.recommended}>ĐỀ XUẤT TỐT NHẤT</span>}
          <div className={styles.profile}><Avatar size={58} src={match.technician.user.avatarUrl} icon={<UserOutlined />} /><div><h2>{match.technician.user.fullName}</h2><p>{match.technician.experienceYears} năm kinh nghiệm · {match.technician.completedJobCount} lượt sửa</p><span><StarFilled /> {Number(match.technician.averageRating).toFixed(1)}/5 ({match.technician.reviewCount} đánh giá)</span></div></div>
          <div className={styles.score}><Progress type="circle" size={76} percent={Math.round(Number(match.totalScore))} strokeColor="#24725a" /><strong>phù hợp</strong></div>
          <div className={styles.facts}><span><EnvironmentOutlined /> Cách {Number(match.distanceKm).toFixed(1)} km</span><span><CalendarOutlined /> Có thể phục vụ {formatSlot()}</span><span><CheckCircleFilled /> Đủ kỹ năng chuyên môn</span></div>
          <Collapse ghost items={[{ key:'detail',label:'Tại sao đề xuất kỹ thuật viên này?',children:<div className={styles.breakdown}>{scoreParts(match).map(([label,value,max]) => <div key={label}><span>{label}</span><Progress percent={Math.round(Number(value)/max*100)} showInfo={false} strokeColor="#2b7a61" /><b>+{Number(value).toFixed(1)}/{max}</b></div>)}<footer>Tổng điểm <strong>{Number(match.totalScore).toFixed(1)}/100</strong></footer></div> }]} />
          <div className={styles.cardAction}><Button type="primary" size="large" onClick={() => setSelected(match)}>Chọn kỹ thuật viên</Button></div>
        </article>)}</section>
      </>}
    </main>
    <Modal open={Boolean(selected)} title="Xác nhận chọn kỹ thuật viên" okText="Gửi đề nghị đặt lịch" cancelText="Xem lại" confirmLoading={submitting} closable={!submitting} maskClosable={!submitting} onCancel={() => setSelected(undefined)} onOk={chooseTechnician}>
      <div className={styles.confirm}><Avatar size={52} src={selected?.technician.user.avatarUrl} icon={<UserOutlined />} /><div><strong>{selected?.technician.user.fullName}</strong><p>{selected ? `${Number(selected.totalScore).toFixed(1)}% phù hợp · Cách ${Number(selected.distanceKm).toFixed(1)} km` : ''}</p></div></div>
      <p>Bạn muốn gửi đề nghị lịch sửa chữa vào <b>{formatSlot()}</b> đến kỹ thuật viên này?</p>
      <div className={styles.notice}><InfoCircleOutlined /> Lịch chỉ được xác nhận sau khi kỹ thuật viên đồng ý.</div>
    </Modal>
  </div>
}
