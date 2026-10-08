import { ArrowLeftOutlined, CalendarOutlined, FileSearchOutlined, StarFilled, UserOutlined } from '@ant-design/icons';
import { Alert, Button, Descriptions, Empty, Spin, Tag, Timeline } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiErrorMessage } from '../api/http';
import { getAdminRequest, type AdminRequestDetail } from '../features/admin/admin.api';
import { requestStatusMeta } from './admin-request-meta';
import styles from './AdminRequestDetailPage.module.scss';
const money = (value: string) => `${Number(value).toLocaleString('vi-VN')}đ`;
const bookingLabels: Record<string, string> = { PENDING: 'Chờ phản hồi', ACCEPTED: 'Đã chấp nhận', REJECTED: 'Đã từ chối', EXPIRED: 'Hết hạn', CANCELLED: 'Đã hủy' };
const quoteLabels: Record<string, string> = { DRAFT: 'Bản nháp', SUBMITTED: 'Đã gửi', ACCEPTED: 'Đã chấp nhận', REJECTED: 'Đã từ chối', SUPERSEDED: 'Đã thay thế', CANCELLED: 'Đã hủy' };
export function AdminRequestDetailPage() { const { id } = useParams(); const navigate = useNavigate(); const [data, setData] = useState<AdminRequestDetail>(); const [error, setError] = useState(''); useEffect(() => { if (id)
    void getAdminRequest(id).then(setData).catch(reason => setError(apiErrorMessage(reason))); }, [id]); if (error)
    return <div className={styles.state}>
<Alert type="error" showIcon message={error}/>
<Button onClick={() => navigate('/admin/requests')}>Quay lại danh sách</Button>
</div>; if (!data)
    return <div className={styles.state}>
<Spin size="large"/>
</div>; const status = requestStatusMeta[data.status]; const address = [data.addressLine, data.ward, data.district, data.city].filter(Boolean).join(', '); return <div className={styles.page}>
<header>
<div>
<button onClick={() => navigate('/admin/requests')}>
<ArrowLeftOutlined /> Danh sách yêu cầu</button>
<strong>
<span>
<FileSearchOutlined />
</span>Chi tiết yêu cầu</strong>
<i />
</div>
</header>
<main>
<section className={styles.hero}>
<div>
<small>{data.code}</small>
<h1>{data.title}</h1>
<p>{data.deviceType.name} · {data.problemType.name}</p>
</div>
<div>
<Tag color={status.color}>{status.label}</Tag>{data.priority === 'URGENT' && <Tag color="red">Cần sửa gấp</Tag>}</div>
</section>
<section className={styles.summary}>
<article>
<UserOutlined />
<span>Khách hàng</span>
<b>{data.customer.fullName}</b>
<small>{data.customer.email}</small>
</article>
<article>
<UserOutlined />
<span>Kỹ thuật viên</span>
<b>{data.assignedTechnician?.fullName ?? 'Chưa phân công'}</b>
<small>{data.assignedTechnician?.phone ?? 'Chưa có thông tin'}</small>
</article>
<article>
<CalendarOutlined />
<span>Thời gian mong muốn</span>
<b>{new Date(data.preferredStartAt).toLocaleString('vi-VN')}</b>
<small>Đến {new Date(data.preferredEndAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</small>
</article>
</section>
<div className={styles.grid}>
<section className={styles.card}>
<h2>Thông tin yêu cầu</h2>
<Descriptions column={1} size="small">
<Descriptions.Item label="Mô tả">{data.description}</Descriptions.Item>
<Descriptions.Item label="Người liên hệ">{data.contactName} · {data.contactPhone}</Descriptions.Item>
<Descriptions.Item label="Địa chỉ">{address}</Descriptions.Item>
<Descriptions.Item label="Ghi chú">{data.addressNote || 'Không có'}</Descriptions.Item>
<Descriptions.Item label="Tọa độ">{data.latitude}, {data.longitude}</Descriptions.Item>
<Descriptions.Item label="Ngày tạo">{new Date(data.createdAt).toLocaleString('vi-VN')}</Descriptions.Item>
</Descriptions>
</section>
<section className={styles.card}>
<h2>Lịch sử trạng thái</h2>
<Timeline items={data.statusHistory.map(item => ({ color: item.toStatus === 'CANCELLED' ? 'red' : item.toStatus === 'COMPLETED' ? 'green' : 'blue', children: <div>
<b>{requestStatusMeta[item.toStatus].label}</b>
<p>{item.changedBy?.fullName ?? 'Hệ thống'} · {new Date(item.createdAt).toLocaleString('vi-VN')}</p>{item.note && <small>{item.note}</small>}</div> }))}/>
</section>
</div>
<section className={styles.card}>
<h2>Đề nghị đặt lịch</h2>{data.bookings.length === 0 ? <Empty description="Chưa có đề nghị đặt lịch"/> : <div className={styles.rows}>{data.bookings.map(item => <article key={item.id}>
<div>
<b>{item.technician.user.fullName}</b>
<p>{new Date(item.scheduledStartAt).toLocaleString('vi-VN')} – {new Date(item.scheduledEndAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</p>
</div>
<div>
<Tag>{bookingLabels[item.status] ?? item.status}</Tag>{item.rejectionReason && <small>Lý do: {item.rejectionReason}</small>}</div>
</article>)}</div>}</section>{data.diagnostic && <section className={styles.card}>
<h2>Kết quả kiểm tra</h2>
<p>
<b>Chẩn đoán:</b> {data.diagnostic.diagnosis}</p>
<p>
<b>Giải pháp:</b> {data.diagnostic.recommendedSolution}</p>
</section>}<section className={styles.card}>
<h2>Báo giá</h2>{data.quotations.length === 0 ? <Empty description="Chưa có báo giá"/> : <div className={styles.quotes}>{data.quotations.map(item => <article key={item.id}>
<div className={styles.quoteHeader}>
<b>Phiên bản {item.version}</b>
<Tag>{quoteLabels[item.status] ?? item.status}</Tag>
<strong>{money(item.totalAmount)}</strong>
</div>
<div className={styles.costTable}>
<div className={styles.costHeading}><span>Hạng mục</span><span>Chi tiết</span><span>Thành tiền</span></div>
{item.items.map(line => <div className={styles.costRow} key={line.id}>
<b>{line.name}</b><span>{line.quantity} {line.unit} × {money(line.unitPrice)}</span><strong>{money(line.lineTotal)}</strong>
</div>)}
<div className={styles.costRow}><b>Công sửa chữa</b><span>Chi phí nhân công</span><strong>{money(item.laborCost)}</strong></div>
<div className={styles.costRow}><b>Chi phí khác</b><span>Phụ phí phát sinh</span><strong>{money(item.additionalCost)}</strong></div>
<div className={`${styles.costRow} ${styles.grandTotal}`}><b>Tổng cộng</b><span>Số tiền khách hàng duyệt</span><strong>{money(item.totalAmount)}</strong></div>
</div>
{item.note && <p className={styles.quoteNote}><b>Ghi chú:</b> {item.note}</p>}
</article>)}</div>}</section>{data.completion && <section className={styles.card}>
<h2>Kết quả sửa chữa</h2>
<p>
<b>Công việc thực hiện:</b> {data.completion.workPerformed}</p>
<p>
<b>Bảo hành:</b> {data.completion.warrantyDays} ngày</p>{data.completion.completionNote && <p>{data.completion.completionNote}</p>}</section>}{data.review && <section className={`${styles.card} ${styles.review}`}>
<StarFilled />
<b>{data.review.rating}/5</b>
<span>{data.review.comment || 'Khách hàng không để lại nhận xét.'}</span>
</section>}</main>
</div>; }
