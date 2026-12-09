import {FinanceReport} from '../components/FinanceReport'
import {TechnicianAvatar} from '../components/TechnicianAvatar'
import {AssignmentJobsPanel} from '../components/AssignmentJobsPanel';
import {RepairPaymentDialog} from '../components/RepairPaymentPanel';
import {DispatchNotifications} from '../components/DispatchNotifications';
import {reportUnable,sourceLabels} from '../features/assignment/assignment.api';
import { collectInspectionCash } from '../features/quotation/quotation.api';
import { getLatestQuotation, retainQuotationPrice, type Quotation } from '../features/quotation/quotation.api';
import { quotationEditorValues } from '../features/quotation/quotation-editor';
import { QuotationHistoryModal } from '../components/QuotationHistoryModal';
import {HomeApplianceIcon} from '../components/HomeApplianceIcon';
import {QuotationEditorFields} from '../components/QuotationEditorFields';
import quoteEditorStyles from '../components/QuotationEditorFields.module.scss';
import {
  ArrowRightOutlined,
  CalendarOutlined,
  CarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  DownOutlined,
  EnvironmentOutlined,
  FileDoneOutlined,
  LogoutOutlined,
  InboxOutlined,
  InfoCircleOutlined,
  MailOutlined,
  PhoneOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  SendOutlined,
  ToolOutlined,
  UserOutlined,
  WalletOutlined,
} from "@ant-design/icons";
import {
  App,
  Button,
  Dropdown,
  Empty,
  Form,
  Image,
  Input,
  InputNumber,
  Modal,
  Spin,
  Tag,
  Tabs,
} from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiErrorMessage } from "../api/http";
import {
  listBookings,
  respondBooking,
  type Booking,
} from "../features/booking/booking.api";
import { useAuth } from "../features/auth/useAuth";
import {
  resolveUploadUrl,
  updateWorkStatus,
} from "../features/service-request/service-request.api";
import {
  createQuotation,
  type CreateQuotationInput,
} from "../features/quotation/quotation.api";
import {
  submitCompletion,
  type SubmitCompletionInput,
} from "../features/completion/completion.api";
import styles from "./TechnicianDashboardPage.module.scss";
import departureStyles from './DepartureConfirmModal.module.scss';
import completionStyles from './CompletionReportModal.module.scss';

const slot = (booking: Booking) => {
  const start = new Date(booking.scheduledStartAt);
  const end = new Date(booking.scheduledEndAt);
  return `${start.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}–${end.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}, ${start.toLocaleDateString("vi-VN")}`;
};
const address = (booking: Booking) =>
  [
    booking.serviceRequest.addressLine,
    booking.serviceRequest.ward,
    booking.serviceRequest.district,
    booking.serviceRequest.city,
  ]
    .filter(Boolean)
    .join(", ");
const addressNote = (booking: Booking) =>
  booking.serviceRequest.addressNote
    ? `Ghi chú: ${booking.serviceRequest.addressNote}`
    : null;
type ScheduleFilter='active'|'payment'|'ended'
const scheduleGroup=(booking:Booking):ScheduleFilter=>{
  const request=booking.serviceRequest
  if(request.status==='COMPLETED')return ['PAID','NOT_REQUIRED'].includes(request.repairPaymentStatus??'')?'ended':'payment'
  if(['REPAIR_DECLINED','CLOSED'].includes(request.status))return ['PAID','NOT_REQUIRED'].includes(request.inspectionPaymentStatus??'')?'ended':'payment'
  return request.status==='CANCELLED'?'ended':'active'
}
const deviceKind=(title:string)=>{const name=title.toLocaleLowerCase('vi-VN');return name.includes('máy giặt')?'washer':name.includes('máy lạnh')?'aircon':name.includes('tủ lạnh')?'fridge':name.includes('bình nóng lạnh')?'heater':'generic'}
const evidence = (booking: Booking) => (
  <div className={styles.evidence}>
    <p>
      <b>Mô tả của khách:</b> {booking.serviceRequest.description}
    </p>
    {booking.serviceRequest.images.length > 0 && (
      <Image.PreviewGroup>
        <div className={styles.requestImages}>
          {booking.serviceRequest.images.map((image) => (
            <Image
              key={image.id}
              width={82}
              height={82}
              src={resolveUploadUrl(image.imageUrl)}
              alt="Ảnh sự cố do khách cung cấp"
            />
          ))}
        </div>
      </Image.PreviewGroup>
    )}
  </div>
);

function InvitationCard({booking,working,onAccept,onReject}:{booking:Booking;working:boolean;onAccept:()=>void;onReject:()=>void}){
  const [clock,setClock]=useState(Date.now())
  useEffect(()=>{const timer=window.setInterval(()=>setClock(Date.now()),1000);return()=>window.clearInterval(timer)},[])
  const deadline=new Date(booking.responseDeadlineAt)
  const seconds=Math.max(0,Math.ceil((deadline.getTime()-clock)/1000))
  const remaining=!Number.isFinite(seconds)?'Chưa có thời hạn':seconds===0?'Đã hết hạn':seconds>=3600?`${Math.floor(seconds/3600)}:${String(Math.floor(seconds%3600/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`:`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`
  const title=booking.serviceRequest.title.toLocaleLowerCase('vi-VN')
  const kind=title.includes('máy giặt')?'washer':title.includes('máy lạnh')?'aircon':title.includes('tủ lạnh')?'fridge':title.includes('bình nóng lạnh')?'heater':'generic'
  return <article className={styles.invitationCard}>
    <div className={styles.invitationTop}><div className={styles.invitationHeading}><span className={styles.deviceIcon}><HomeApplianceIcon kind={kind}/></span><div><h3>{booking.serviceRequest.title}</h3><p>Khách hàng gửi lời mời</p></div></div><div className={styles.deadline}><span>Thời gian phản hồi</span><time dateTime={booking.responseDeadlineAt} title={Number.isFinite(deadline.getTime())?`Hạn phản hồi: ${deadline.toLocaleString('vi-VN')}`:undefined}>{remaining}</time></div></div>
    <div className={styles.invitationInfo}><p><CalendarOutlined/>{slot(booking)}</p><p><EnvironmentOutlined/>{[booking.serviceRequest.ward,booking.serviceRequest.district,booking.serviceRequest.city].filter(Boolean).join(', ')||booking.serviceRequest.addressLine}</p></div>
    <details className={styles.invitationDetails}><summary>Xem chi tiết <DownOutlined/></summary><div><p className={styles.code}>Mã yêu cầu: {booking.serviceRequest.code}</p><p><b>Địa chỉ:</b> {address(booking)}</p>{addressNote(booking)&&<p>{addressNote(booking)}</p>}<p><b>Liên hệ:</b> {booking.serviceRequest.contactName} · {booking.serviceRequest.contactPhone}</p>{evidence(booking)}</div></details>
    <footer className={styles.invitationActions}><Button danger onClick={onReject}>Từ chối</Button><Button type="primary" loading={working} onClick={onAccept}>Nhận lịch</Button></footer>
  </article>
}

export function TechnicianDashboardPage({avatarUrl}: {avatarUrl?:string|null}) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [activeTab,setActiveTab]=useState('requests');
  const [scheduleFilter,setScheduleFilter]=useState<ScheduleFilter>('active');
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<string>();
  const [rejecting, setRejecting] = useState<Booking>();
  const [reason, setReason] = useState("");
  const [unable,setUnable]=useState<Booking>();const [unableReason,setUnableReason]=useState('');
  const submitUnable=async()=>{if(!unable||unableReason.trim().length<10)return;try{setWorkingId(unable.id);await reportUnable(unable.serviceRequest.id,unable.serviceRequest.scheduleVersion??unable.scheduleVersion,unableReason.trim());setUnable(undefined);message.success('Đã báo sự cố. Hệ thống tìm người thay; nếu không có sẽ chuyển Admin.');await load()}catch(e){message.error(apiErrorMessage(e))}finally{setWorkingId(undefined)}};
  const [quoting, setQuoting] = useState<Booking>();
  const [sourceQuote,setSourceQuote]=useState<Quotation>();
  const [historyRequestId,setHistoryRequestId]=useState<string>();
  const [retaining,setRetaining]=useState<Booking>();
  const [explanation,setExplanation]=useState('');
  const [quoteForm] = Form.useForm<CreateQuotationInput>();
  const [collecting,setCollecting]=useState<Booking>();const [receiptNote,setReceiptNote]=useState('');
  const confirmCash=async()=>{if(!collecting||receiptNote.trim().length<5)return;try{setWorkingId(collecting.id);await collectInspectionCash(collecting.serviceRequest.id,receiptNote.trim());setCollecting(undefined);setReceiptNote('');message.success('Đã ghi nhận thu tiền mặt và kết thúc yêu cầu');await load()}catch(e){message.error(apiErrorMessage(e))}finally{setWorkingId(undefined)}};
  const [completing, setCompleting] = useState<Booking>();
  const [completionForm] = Form.useForm<SubmitCompletionInput>();
  const [now, setNow] = useState(Date.now());
  const load = useCallback(async () => {
    try {
      setLoading(true);
      setBookings((await listBookings()).items);
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [message]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(()=>{const refresh=()=>{if(document.visibilityState==='visible')void load()};const timer=window.setInterval(refresh,30000);window.addEventListener('focus',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh)}},[load]);
  const pending = useMemo(
    () => bookings.filter((item) => item.status === "PENDING"),
    [bookings],
  );
  const accepted = bookings.filter((item) => item.status === "ACCEPTED");
  const activeAccepted = accepted.filter(
    (item) =>
      item.serviceRequest.status !== "COMPLETED" &&
      item.serviceRequest.status !== "CANCELLED" && item.serviceRequest.status !== "CLOSED",
  );
  const completed = bookings.filter(
    (item) => item.serviceRequest.status === "COMPLETED",
  );
  const scheduleCounts={active:accepted.filter(b=>scheduleGroup(b)==='active').length,payment:accepted.filter(b=>scheduleGroup(b)==='payment').length,ended:accepted.filter(b=>scheduleGroup(b)==='ended').length}
  const visibleSchedule=accepted.filter(b=>scheduleGroup(b)===scheduleFilter)
  const logout = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };
  const accept = (booking: Booking) =>
    modal.confirm({
      title: "Xác nhận nhận lịch sửa chữa?",
      content: (
        <>
          <p>
            <b>{booking.serviceRequest.title}</b>
          </p>
          <p>{slot(booking)}</p>
          <p>{address(booking)}</p>
        </>
      ),
      okText: "Chấp nhận lịch",
      cancelText: "Để sau",
      async onOk() {
        try {
          setWorkingId(booking.id);
          await respondBooking(booking.id, "ACCEPTED");
          message.success("Đã chấp nhận lịch sửa chữa");
          await load();
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setWorkingId(undefined);
        }
      },
    });
  const reject = async () => {
    if (!rejecting || reason.trim().length < 5) {
      message.warning("Vui lòng nhập lý do ít nhất 5 ký tự");
      return;
    }
    try {
      setWorkingId(rejecting.id);
      await respondBooking(rejecting.id, "REJECTED", reason.trim());
      message.success("Đã từ chối đề nghị đặt lịch");
      setRejecting(undefined);
      setReason("");
      await load();
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setWorkingId(undefined);
    }
  };
  const advanceWork = (
    booking: Booking,
    status: "TRAVELING" | "INSPECTING" | "REPAIRING",
  ) => {
    const isLateDeparture = status === "TRAVELING" && Date.now() > new Date(booking.scheduledStartAt).getTime();
    const content = {
      TRAVELING: {
        title: "Xác nhận bắt đầu di chuyển?",
        description: isLateDeparture ? "Bạn đang bắt đầu sau giờ hẹn. Khách hàng sẽ được thông báo rằng bạn đang di chuyển." : "Khách hàng sẽ được thông báo rằng bạn đang di chuyển.",
        button: "Bắt đầu di chuyển",
        success: "Đã cập nhật trạng thái đang di chuyển",
      },
      INSPECTING: {
        title: "Xác nhận đã đến địa điểm?",
        description:
          "Công việc sẽ chuyển sang trạng thái đang kiểm tra thiết bị.",
        button: "Bắt đầu kiểm tra",
        success: "Đã bắt đầu kiểm tra thiết bị",
      },
      REPAIRING: {
        title: "Xác nhận bắt đầu sửa chữa?",
        description:
          "Khách hàng đã duyệt báo giá. Công việc sẽ chuyển sang trạng thái đang sửa chữa.",
        button: "Bắt đầu sửa chữa",
        success: "Đã bắt đầu sửa chữa",
      },
    }[status];
    const compactConfirmation=status==='TRAVELING'||status==='INSPECTING'||status==='REPAIRING';
    return modal.confirm({
      className: compactConfirmation?departureStyles.dialog:undefined,
      width: status==='REPAIRING'?420:compactConfirmation?440:undefined,
      centered: compactConfirmation?true:undefined,
      closable: compactConfirmation?true:undefined,
      icon: compactConfirmation?null:undefined,
      title: compactConfirmation?null:content.title,
      content: status==='REPAIRING'?<div className={departureStyles.content}><span className={departureStyles.icon}><ToolOutlined/></span><h2>Bắt đầu sửa chữa?</h2><div className={departureStyles.approved}><CheckCircleOutlined/> Khách hàng đã duyệt báo giá</div><p>Bạn có thể bắt đầu sửa chữa theo phương án đã thống nhất.</p></div>:status==='INSPECTING'?<div className={departureStyles.content}><span className={`${departureStyles.icon} ${departureStyles.arrivalIcon}`}><EnvironmentOutlined/><CheckCircleOutlined className={departureStyles.arrivalCheck}/></span><h2>Đã đến địa điểm sửa chữa?</h2><p>Xác nhận bạn đã đến địa chỉ của khách hàng để bắt đầu kiểm tra thiết bị.</p><div className={departureStyles.nextStatus}><FileDoneOutlined/><div><span>Trạng thái tiếp theo</span><strong>Đang kiểm tra thiết bị</strong></div></div></div>:status==='TRAVELING'?<div className={departureStyles.content}><span className={departureStyles.icon}><SendOutlined/></span><h2>Bắt đầu di chuyển</h2><p>Khách hàng sẽ nhận được thông báo khi bạn bắt đầu di chuyển.</p>{isLateDeparture&&<div className={departureStyles.warning}><strong><ClockCircleOutlined/> Đã quá giờ hẹn</strong><span>Bạn đang bắt đầu di chuyển muộn hơn lịch đã xác nhận.</span></div>}</div>:content.description,
      footer: compactConfirmation?(_,{OkBtn,CancelBtn})=><div className={departureStyles.actions}><CancelBtn/><OkBtn/></div>:undefined,
      okText: status==='TRAVELING'?'Xác nhận di chuyển':content.button,
      cancelText: "Quay lại",
      async onOk() {
        try {
          setWorkingId(booking.id);
          await updateWorkStatus(booking.serviceRequest.id, status);
          message.success(content.success);
          await load();
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setWorkingId(undefined);
        }
      },
    });
  };
  const openQuote = async (booking: Booking) => {
    try {
      setWorkingId(booking.id);
      const previous = booking.serviceRequest.quotations[0]?.status === 'REJECTED' ? await getLatestQuotation(booking.serviceRequest.id) : undefined;
      if(previous && previous.status!=='REJECTED'){message.warning('Báo giá đã thay đổi. Vui lòng cập nhật danh sách.');await load();return}
      quoteForm.resetFields();
      setSourceQuote(previous);
      setQuoting(booking);
      quoteForm.setFieldsValue(previous ? quotationEditorValues(previous) : {additionalCost:0,items:[{itemType:'PART',name:'',quantity:1,unit:'cái',unitPrice:0}]});
    } catch(error) {message.error(apiErrorMessage(error))} finally {setWorkingId(undefined)}
  };
  const keepPrice = async()=>{
    if(!retaining||explanation.trim().length<10)return;
    try{setWorkingId(retaining.id);await retainQuotationPrice(retaining.serviceRequest.quotations[0].id,explanation.trim());setRetaining(undefined);setExplanation('');message.success('Đã gửi giải thích và giữ nguyên báo giá để khách xác nhận');await load()}catch(error){message.error(apiErrorMessage(error))}finally{setWorkingId(undefined)}
  };
  const submitQuote = async (values: CreateQuotationInput) => {
    if (!quoting) return;
    try {
      setWorkingId(quoting.id);
      await createQuotation(quoting.serviceRequest.id, { ...values, baseQuotationId: sourceQuote?.id, laborCost: 0 });
      message.success("Đã gửi báo giá cho khách hàng xác nhận");
      setQuoting(undefined);
      quoteForm.resetFields();
      await load();
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setWorkingId(undefined);
    }
  };
  const submitDone = async (values: SubmitCompletionInput) => {
    if (!completing) return;
    try {
      setWorkingId(completing.id);
      await submitCompletion(completing.serviceRequest.id, values);
      message.success("Đã gửi kết quả để khách hàng xác nhận");
      setCompleting(undefined);
      completionForm.resetFields();
      await load();
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setWorkingId(undefined);
    }
  };
  return (
    <div className={styles.page}>
      <header>
        <div>
          <a href="/app" className={styles.brand}>
            <span>
              <ToolOutlined />
            </span>
            <b>FixLink</b>
          </a>
          <nav>
            <a className={activeTab==='requests'?styles.active:undefined} href="#requests" onClick={e=>{e.preventDefault();setActiveTab('requests')}}>
              Đề nghị mới
            </a>
            <a className={activeTab==='jobs'?styles.active:undefined} href="#jobs" onClick={e=>{e.preventDefault();setActiveTab('jobs')}}>Việc phù hợp</a>
            <a className={activeTab==='schedule'?styles.active:undefined} href="#schedule" onClick={e=>{e.preventDefault();setActiveTab('schedule')}}>Lịch của tôi</a>
          <a className={activeTab==='finance'?styles.active:undefined} href="#finance" onClick={e=>{e.preventDefault();setActiveTab('finance')}}>Tiền dịch vụ</a></nav>
          <DispatchNotifications bell/>
          <Dropdown
            trigger={["click"]}
            menu={{
              items: [
                {
                  key: "logout",
                  label: "Đăng xuất",
                  icon: <LogoutOutlined />,
                  onClick: logout,
                },
              ],
            }}
          >
            <button className={styles.user}>
              <TechnicianAvatar avatarUrl={avatarUrl} name={user?.fullName} size={40}/>
              <span>
                <strong>{user?.fullName}</strong>
                <small>Kỹ thuật viên</small>
              </span>
              <DownOutlined />
            </button>
          </Dropdown>
        </div>
      </header>
      <main>
        <div className={styles.mobileTabs} role="navigation" aria-label="Điều hướng công việc">{[{key:'requests',label:`Đề nghị mới (${pending.length})`},{key:'finance',label:'Tiền dịch vụ'},{key:'jobs',label:'Việc phù hợp'},{key:'schedule',label:`Lịch của tôi (${scheduleCounts.active})`}].map(tab=><button key={tab.key} type="button" aria-pressed={activeTab===tab.key} className={activeTab===tab.key?styles.mobileTabActive:undefined} onClick={()=>setActiveTab(tab.key)}>{tab.label}</button>)}</div>
        {activeTab!=='schedule'&&activeTab!=='finance'&&<><section className={styles.hero}>
          <div>
            <span>
              <i /> Sẵn sàng nhận việc
            </span>
            <h1>Xin chào, {user?.fullName.split(" ").at(-1)}!</h1>
            <p>Quản lý công việc và lịch sửa chữa của bạn.</p>
          </div>
          <svg className={styles.heroArtwork} viewBox="0 0 120 120" fill="none" aria-hidden="true"><circle cx="60" cy="60" r="55" fill="#dae9de"/><path d="M43 46V34a7 7 0 0 1 7-7h20a7 7 0 0 1 7 7v12" stroke="#518267" strokeWidth="7"/><rect x="19" y="44" width="82" height="51" rx="10" fill="#507d62"/><path d="M19 55a10 10 0 0 1 10-10h62a10 10 0 0 1 10 10v10H19V55Z" fill="#659775"/><rect x="53" y="59" width="14" height="13" rx="3" fill="#e4f0e7"/><path d="m89 15 3 9 9 3-9 3-3 9-3-9-9-3 9-3 3-9Z" fill="#47785c"/></svg>
        </section>
        <section className={styles.stats}>
          <article>
            <MailOutlined />
            <div>
              <small>Đề nghị đang chờ</small>
              <strong>{pending.length}</strong>
            </div>
          </article>
          <article>
            <CalendarOutlined />
            <div>
              <small>Lịch đang thực hiện</small>
              <strong>{activeAccepted.length}</strong>
            </div>
          </article>
          <article>
            <CheckCircleOutlined />
            <div>
              <small>Đã hoàn thành</small>
              <strong>{completed.length}</strong>
            </div>
          </article>
        </section>
        </>}
        <section className={`${styles.content} ${activeTab==='requests'?styles.requestsContent:['schedule','finance'].includes(activeTab)?styles.scheduleContent:''}`}>
          <div className={styles.mainColumn}>
            <div className={styles.panel} id="requests" hidden={activeTab!=='requests'}>
              <header>
                <div>
                  <h2>Đề nghị đặt lịch mới</h2>
                  <p>Phản hồi lời mời từ khách hàng.</p>
                </div>
                <Button icon={<ReloadOutlined/>} onClick={load}>Làm mới</Button>
              </header>
              {loading ? (
                <div className={styles.loading}>
                  <Spin />
                </div>
              ) : pending.length === 0 ? (
                <div className={styles.invitationEmpty}><span className={styles.emptyIcon}><InboxOutlined/></span><h3>Chưa có đề nghị mới</h3><p>Bạn có thể tìm thêm công việc phù hợp với chuyên môn và lịch trống của mình.</p><Button type="primary" onClick={()=>setActiveTab('jobs')}>Khám phá việc phù hợp <ArrowRightOutlined/></Button></div>
              ) : (
                <div className={styles.list}>
                  {pending.map((booking) => <InvitationCard key={booking.id} booking={booking} working={workingId===booking.id} onAccept={()=>accept(booking)} onReject={()=>setRejecting(booking)}/>)}
                </div>
              )}
              <div className={styles.responsePolicy}><SafetyCertificateOutlined/> Chỉ nhận việc khi bạn có thể đáp ứng đúng lịch hẹn.</div>
            </div>
            {activeTab==='finance'&&<FinanceReport/>}
            {activeTab==='jobs'&&<AssignmentJobsPanel onAssigned={()=>{void load();setActiveTab('schedule')}}/>}
            <div className={styles.schedulePanel} id="schedule" hidden={activeTab!=='schedule'}>
              <header className={styles.scheduleHeading}>
                <div>
                  <h1>Lịch của tôi</h1>
                  <p>Quản lý lịch hẹn và tiến độ sửa chữa.</p>
                </div>
                <Button icon={<ReloadOutlined/>} onClick={load}>Làm mới</Button>
              </header>
              <div className={styles.scheduleStats}><article><CalendarOutlined/><strong>{scheduleCounts.active}</strong><span>Đang thực hiện</span></article><article><WalletOutlined/><strong>{scheduleCounts.payment}</strong><span>Cần thanh toán</span></article><article><CheckCircleOutlined/><strong>{scheduleCounts.ended}</strong><span>Đã kết thúc</span></article></div>
              <Tabs className={styles.scheduleFilters} activeKey={scheduleFilter} onChange={key=>setScheduleFilter(key as ScheduleFilter)} items={[{key:'active',label:'Đang thực hiện'},{key:'payment',label:'Chờ thanh toán'},{key:'ended',label:'Đã kết thúc'}]}/>
              {loading ? (
                <div className={styles.loading}>
                  <Spin />
                </div>
              ) : visibleSchedule.length === 0 ? (
                <div className={styles.scheduleEmpty}><Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={scheduleFilter==='active'?'Bạn chưa có công việc đang thực hiện.':scheduleFilter==='payment'?'Không có công việc chờ thanh toán.':'Bạn chưa có công việc đã kết thúc.'}/></div>
              ) : (
                <div className={styles.scheduleList}>
                  {visibleSchedule.map((booking) => {
                    const workStatus = booking.serviceRequest.status;
                    const travelAllowedAt = new Date(new Date(booking.scheduledStartAt).getTime() - 60 * 60_000);
                    const appointmentOverdue = now >= new Date(booking.scheduledEndAt).getTime();
                    const canStartTravel = !appointmentOverdue && now >= travelAllowedAt.getTime();
                    const meta =
                      workStatus === "CANCELLED" ? {color:"default",label:"Đã hủy"} : workStatus === "CLOSED" ? {color:"default",label:"Đã kết thúc · Không sửa"} : workStatus === "REPAIR_DECLINED" ? {color:"orange",label:"Không sửa · Chờ thu phí"} : workStatus === "ASSIGNED"
                        ? { color: "blue", label: "Đã phân công" }
                        : workStatus === "TRAVELING"
                          ? { color: "cyan", label: "Đang di chuyển" }
                          : workStatus === "INSPECTING" && booking.serviceRequest.quotations[0]?.status==='REJECTED'
                            ? { color: "orange", label: "Chờ điều chỉnh báo giá" }
                          : workStatus === "INSPECTING"
                            ? { color: "blue", label: "Đang kiểm tra" }
                            : workStatus === "AWAITING_QUOTE_APPROVAL"
                              ? {
                                  color: "orange",
                                  label: "Chờ duyệt báo giá",
                                }
                              : workStatus === "QUOTE_APPROVED"
                                ? {
                                    color: "lime",
                                    label: "Đã duyệt báo giá",
                                  }
                                : workStatus === "REPAIRING"
                                  ? {
                                      color: "processing",
                                      label: "Đang sửa chữa",
                                    }
                                  : workStatus ===
                                      "AWAITING_CUSTOMER_CONFIRMATION"
                                    ? {
                                        color: "purple",
                                        label: "Chờ xác nhận hoàn tất",
                                      }
                                    : {
                                        color: "green",
                                        label: scheduleGroup(booking)==='payment'?"Chờ thanh toán":"Đã hoàn thành",
                                      };
                    return (
                      <article className={styles.scheduleCard} key={booking.id}>
                        <div className={styles.scheduleCardTop}><div className={styles.scheduleDevice}><span className={styles.deviceIcon}><HomeApplianceIcon kind={deviceKind(booking.serviceRequest.title)}/></span><div><h2>{booking.serviceRequest.title}</h2>{booking.assignmentSource&&<p>{booking.assignmentSource==='PREFERRED'?'Khách hàng lựa chọn':sourceLabels[booking.assignmentSource]??booking.assignmentSource}</p>}</div></div><span className={styles.scheduleStatus} data-tone={meta.color}>{meta.label}</span></div>
                        <div className={styles.scheduleInfo}>
                          <span>
                            <CalendarOutlined />
                            <b>{slot(booking)}</b>
                          </span>
                          <span>
                            <EnvironmentOutlined />
                            <b>{address(booking)}</b>
                          </span>
                          <span>
                            <UserOutlined />
                            <b>{booking.serviceRequest.contactName}</b>
                            {booking.serviceRequest.contactPhone&&<a className={styles.callCustomer} href={`tel:${booking.serviceRequest.contactPhone}`} aria-label={`Gọi ${booking.serviceRequest.contactName}`}><PhoneOutlined/></a>}
                          </span>
                        </div>
                        {workStatus==='ASSIGNED'&&<div className={styles.departureNotice}><ClockCircleOutlined/><span>{appointmentOverdue ? "Lịch đã quá hạn. Chờ khách chọn lại ngày hoặc hủy yêu cầu." : canStartTravel ? now > new Date(booking.scheduledStartAt).getTime() ? "Đã quá giờ hẹn" : "Đã đến thời gian có thể di chuyển" : `Có thể bắt đầu di chuyển từ ${travelAllowedAt.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})} ngày ${travelAllowedAt.toLocaleDateString('vi-VN')}`}</span></div>}
                        {workStatus === "INSPECTING" && booking.serviceRequest.quotations[0]?.status==='REJECTED' && <div className={styles.negotiationSummary}><b>Khách yêu cầu điều chỉnh báo giá · Phiên bản {booking.serviceRequest.quotations[0].version}</b><p>Lý do: {booking.serviceRequest.quotations[0].rejectionReason}</p><p>Báo giá trước đó: <b>{Number(booking.serviceRequest.quotations[0].totalAmount).toLocaleString('vi-VN')}đ</b> · Phí kiểm tra: {Number(booking.serviceRequest.inspectionFee).toLocaleString('vi-VN')}đ</p></div>}
                        {['REPAIR_DECLINED','CLOSED'].includes(workStatus)&&<div className={styles.settlement}><b>{workStatus==='CLOSED'?'Đã kết thúc · Không sửa chữa':'Khách không tiếp tục sửa chữa'}</b><p>Lý do: {booking.serviceRequest.repairDeclinedReason}</p><VoucherCheckout requestId={booking.serviceRequest.id} readOnly/><p>Phí kiểm tra (trước ưu đãi): {Number(booking.serviceRequest.inspectionAmountDue??0).toLocaleString('vi-VN')}đ · {booking.serviceRequest.inspectionPaymentStatus==='PAID'?(booking.serviceRequest.inspectionPaymentMethod==='PAYPAL_SANDBOX'?'PayPal Sandbox (thử nghiệm)':booking.serviceRequest.inspectionPaymentMethod==='BANK_TRANSFER'?'Đã chuyển khoản vào tài khoản hệ thống':'Đã thu tiền mặt'):booking.serviceRequest.inspectionPaymentStatus==='NOT_REQUIRED'?'Không cần thu phí':booking.serviceRequest.bankTransfer?.status==='PENDING'?'Chờ Admin đối chiếu chuyển khoản':'Chưa thanh toán'}</p>{workStatus==='REPAIR_DECLINED'&&<Button type="primary" disabled={booking.serviceRequest.isTestRequest||booking.serviceRequest.bankTransfer?.status==='PENDING'} onClick={()=>{setCollecting(booking);setReceiptNote('')}}>{booking.serviceRequest.isTestRequest?'Bản thử: chỉ dùng mô phỏng thanh toán':'Xác nhận đã thu tiền mặt'}</Button>}</div>}
                        {workStatus==='COMPLETED'&&<div className={styles.schedulePayment}><Tag color={booking.serviceRequest.repairPaymentStatus==='PAID'?'success':'orange'}>{booking.serviceRequest.repairPaymentStatus==='PAID'?'Đã thanh toán':booking.serviceRequest.repairPaymentStatus==='NOT_REQUIRED'?'Không cần thanh toán':'Chưa thanh toán sửa chữa'}</Tag><RepairPaymentDialog requestId={booking.serviceRequest.id}/></div>}
                        <details className={styles.scheduleDetails}><summary>Xem chi tiết <DownOutlined/></summary><div><p className={styles.code}>Mã yêu cầu: {booking.serviceRequest.code}</p><p><b>Liên hệ:</b> {booking.serviceRequest.contactName} · {booking.serviceRequest.contactPhone}</p>{addressNote(booking)&&<p>{addressNote(booking)}</p>}{evidence(booking)}{booking.serviceRequest.quotations.length>0&&<Button className={styles.historyButton} onClick={()=>setHistoryRequestId(booking.serviceRequest.id)}>Xem lịch sử báo giá</Button>}</div></details>
                        <footer className={styles.scheduleActions}>{["ASSIGNED","TRAVELING"].includes(workStatus)&&<Button className={styles.unableButton} danger type="text" onClick={()=>{setUnable(booking);setUnableReason("")}}>Báo không thể thực hiện</Button>}
                          {workStatus === "ASSIGNED" && (
                            <>
                              <Button
                                type="primary"
                                icon={<CarOutlined />}
                                disabled={!canStartTravel}
                                loading={workingId === booking.id}
                                onClick={() => advanceWork(booking, "TRAVELING")}
                              >
                                Bắt đầu di chuyển
                              </Button>
                            </>
                          )}
                          {workStatus === "TRAVELING" && (
                            <Button
                              type="primary"
                              icon={<SearchOutlined />}
                              loading={workingId === booking.id}
                              onClick={() => advanceWork(booking, "INSPECTING")}
                            >
                              Đã đến nơi · Bắt đầu kiểm tra
                            </Button>
                          )}
                          {workStatus === "INSPECTING" && booking.serviceRequest.quotations[0]?.status==='REJECTED'&&<Button onClick={()=>{setRetaining(booking);setExplanation('')}}>Giữ nguyên báo giá</Button>}
                          {workStatus === "INSPECTING" && (
                            <Button
                              type="primary"
                              loading={workingId===booking.id}
                              onClick={() => void openQuote(booking)}
                            >
                              {booking.serviceRequest.quotations[0]?.status==='REJECTED'?'Điều chỉnh báo giá':'Lập báo giá'}
                            </Button>
                          )}
                          {workStatus === "QUOTE_APPROVED" && (
                            <Button
                              type="primary"
                              loading={workingId === booking.id}
                              onClick={() => advanceWork(booking, "REPAIRING")}
                            >
                              Bắt đầu sửa chữa
                            </Button>
                          )}
                          {workStatus === "REPAIRING" && (
                            <Button
                              type="primary"
                              onClick={() => {
                                setCompleting(booking);
                                completionForm.setFieldsValue({
                                  warrantyDays: 30,
                                });
                              }}
                            >
                              Báo hoàn tất sửa chữa
                            </Button>
                          )}
                        </footer>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          {activeTab==='jobs'&&<aside>
            <SafetyCertificateOutlined />
            <div>
              <h3>Chủ động nhận việc</h3>
              <p>
                Bạn có thể chủ động nhận công việc trước hạn. Hệ thống kiểm tra lại lịch và khả dụng khi bạn xác nhận.
              </p>
            </div>
          </aside>}
        </section>
      </main>
      <Modal
        open={Boolean(rejecting)}
        title="Từ chối đề nghị đặt lịch"
        okText="Xác nhận từ chối"
        cancelText="Quay lại"
        okButtonProps={{ danger: true, loading: Boolean(workingId) }}
        onCancel={() => {
          setRejecting(undefined);
          setReason("");
        }}
        onOk={reject}
      >
        <p>
          Vui lòng cho biết lý do để hệ thống hỗ trợ khách chọn kỹ thuật viên
          khác.
        </p>
        <Input.TextArea
          rows={4}
          maxLength={500}
          showCount
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Ví dụ: Tôi đã có lịch khác trong khung giờ này"
        />
      </Modal>
      <Modal open={Boolean(collecting)} title="Xác nhận đã thu phí kiểm tra bằng tiền mặt" okText="Đã thu đủ tiền" cancelText="Quay lại" confirmLoading={Boolean(workingId)} okButtonProps={{disabled:receiptNote.trim().length<5}} onCancel={()=>setCollecting(undefined)} onOk={confirmCash}>
        <p>Chỉ xác nhận sau khi thực nhận đủ <b>{Number(collecting?.serviceRequest.inspectionAmountDue??0).toLocaleString('vi-VN')}đ</b>. Yêu cầu sẽ kết thúc với kết quả không sửa chữa.</p>
        <Input.TextArea rows={3} maxLength={500} value={receiptNote} onChange={e=>setReceiptNote(e.target.value)} placeholder="Ghi chú biên nhận, ít nhất 5 ký tự"/>
      </Modal>
<Modal open={Boolean(unable)} title="Báo không thể thực hiện" okText="Gửi và tìm người thay" cancelText="Quay lại" onCancel={()=>setUnable(undefined)} onOk={()=>void submitUnable()} confirmLoading={Boolean(workingId)} okButtonProps={{disabled:unableReason.trim().length<10}}><p>Dành cho bất khả kháng trước khi bắt đầu kiểm tra. Lịch sử và lý do sẽ được lưu, hệ thống thử phân công lại trước khi chuyển Admin.</p><Input.TextArea rows={3} maxLength={500} showCount value={unableReason} onChange={e=>setUnableReason(e.target.value)} placeholder="Lý do cụ thể, ít nhất 10 ký tự"/></Modal>
      <QuotationHistoryModal requestId={historyRequestId} onClose={()=>setHistoryRequestId(undefined)}/>
      <Modal open={Boolean(retaining)} title="Giữ nguyên báo giá" okText="Gửi giải thích cho khách" cancelText="Quay lại" confirmLoading={Boolean(workingId)} okButtonProps={{disabled:explanation.trim().length<10}} onCancel={()=>setRetaining(undefined)} onOk={keepPrice}>
        <p>Giữ nguyên phiên bản {retaining?.serviceRequest.quotations[0]?.version} và tổng tiền <b>{Number(retaining?.serviceRequest.quotations[0]?.totalAmount??0).toLocaleString('vi-VN')}đ</b>. Khách sẽ xem giải thích và xác nhận lại.</p>
        <Form layout="vertical"><Form.Item label="Giải thích vì sao không thể điều chỉnh thêm" required><Input.TextArea rows={4} maxLength={2000} showCount value={explanation} onChange={e=>setExplanation(e.target.value)} placeholder="Nhập lời giải thích ít nhất 10 ký tự"/></Form.Item></Form>
      </Modal>
      <Modal
        className={quoteEditorStyles.dialog}
        width={740}
        centered
        open={Boolean(quoting)}
        title={<div className={quoteEditorStyles.heading}><span className={quoteEditorStyles.headingIcon}><FileDoneOutlined/></span><div><h2>{sourceQuote?`Điều chỉnh báo giá · Phiên bản ${sourceQuote.version+1}`:'Lập báo giá sửa chữa'}</h2><p>{quoting?.serviceRequest.title}</p></div></div>}
        okText={<>Gửi báo giá cho khách <SendOutlined/></>}
        cancelText="Quay lại"
        footer={(_,{OkBtn,CancelBtn})=><div className={quoteEditorStyles.footer}><CancelBtn/><OkBtn/></div>}
        confirmLoading={Boolean(workingId)}
        onCancel={() => {
          setQuoting(undefined);
          quoteForm.resetFields();
        }}
        onOk={() => quoteForm.submit()}
      >
        {sourceQuote&&<div className={quoteEditorStyles.revision}><p>Điều chỉnh từ phiên bản {sourceQuote.version} · Tổng cũ: <b>{Number(sourceQuote.totalAmount).toLocaleString('vi-VN')}đ</b></p><p>Lý do của khách: {sourceQuote.rejectionReason}</p><p>Phí kiểm tra giữ nguyên. Khi gửi, hệ thống lưu thành phiên bản {sourceQuote.version+1}.</p></div>}
        <Form form={quoteForm} layout="vertical" onFinish={submitQuote}>
          <QuotationEditorFields key={`${quoting?.id}-${sourceQuote?.id??'new'}`} inspectionFee={quoting?.serviceRequest.inspectionFee??0} noteInitiallyOpen={Boolean(sourceQuote?.note)}/>
        </Form>
      </Modal>
      <Modal
        open={Boolean(completing)}
        className={completionStyles.dialog}
        width={480}
        centered
        title={<div className={completionStyles.heading}><span className={completionStyles.icon}><FileDoneOutlined/></span><div><h2>Báo hoàn tất sửa chữa</h2><p>Gửi kết quả để khách hàng xác nhận.</p></div></div>}
        okText="Gửi khách xác nhận"
        cancelText="Quay lại"
        footer={(_,{OkBtn,CancelBtn})=><div className={completionStyles.actions}><CancelBtn/><OkBtn/></div>}
        confirmLoading={Boolean(workingId)}
        onCancel={() => {
          setCompleting(undefined);
          completionForm.resetFields();
        }}
        onOk={() => completionForm.submit()}
      >
        <Form className={completionStyles.form} form={completionForm} layout="vertical" onFinish={submitDone}>
          <Form.Item
            name="workPerformed"
            label="Công việc đã thực hiện"
            rules={[
              { required: true, min: 10, message: "Mô tả ít nhất 10 ký tự" },
            ]}
          >
            <Input.TextArea
              rows={3}
              placeholder="Mô tả công việc đã thực hiện..."
            />
          </Form.Item>
          <Form.Item
            label="Thời hạn bảo hành"
            required
          >
            <div className={completionStyles.warrantyRow}><span className={completionStyles.warrantyTitle}><SafetyCertificateOutlined/> Bảo hành sửa chữa</span><div className={completionStyles.warrantyInput}><Form.Item name="warrantyDays" noStyle rules={[{required:true}]}><InputNumber aria-label="Thời hạn bảo hành (ngày)" min={0} max={3650}/></Form.Item><span>ngày</span></div></div>
          </Form.Item>
          <details className={completionStyles.notes}><summary><span>＋ Ghi chú bàn giao <small>(Tùy chọn)</small></span><DownOutlined/></summary><Form.Item name="completionNote">
            <Input.TextArea
              rows={3}
              maxLength={2000}
              aria-label="Ghi chú bàn giao"
              placeholder="Hướng dẫn sử dụng hoặc lưu ý cho khách hàng"
            />
          </Form.Item></details>
          <p className={completionStyles.notice}><InfoCircleOutlined/> Công việc sẽ chờ khách hàng xác nhận kết quả sửa chữa.</p>
        </Form>
      </Modal>
    </div>
  );
}
import {VoucherCheckout} from '../components/VoucherCheckout'
