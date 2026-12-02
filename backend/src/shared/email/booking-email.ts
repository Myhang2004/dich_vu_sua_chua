import nodemailer from "nodemailer";
import { env } from "../../config/env.js";

interface BookingEmailInput { technicianEmail: string; technicianName: string; requestCode: string; requestTitle: string; scheduledStartAt: Date; scheduledEndAt: Date; responseDeadlineAt: Date; district?: string | null; city: string }
interface BookingResponseEmailInput { customerEmail: string; customerName: string; technicianName: string; requestCode: string; requestTitle: string; scheduledStartAt: Date; scheduledEndAt: Date; decision: "ACCEPTED" | "REJECTED"; rejectionReason?: string | null }
const configured = !env.DISABLE_EMAIL && Boolean(env.SMTP_HOST && env.SMTP_PORT && env.SMTP_USER && env.SMTP_PASSWORD && env.MAIL_FROM);
const transporter = configured ? nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE ?? env.SMTP_PORT === 465, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000, auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } }) : null;
const escapeHtml = (value: string) => value.replace(/[&<>'"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character] ?? character);
const formatDateTime = (date: Date) => new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" }).format(date);

export function assignmentEmailConfigured(): boolean { return Boolean(transporter && env.MAIL_FROM); }
export async function sendPasswordOtpEmail(input: { email: string; name: string; code: string }): Promise<void> {
  if (!transporter || !env.MAIL_FROM) throw new Error('SMTP chưa được cấu hình');
  await transporter.sendMail({ from: env.MAIL_FROM, to: input.email, subject: '[FixLink] Mã xác minh đặt lại mật khẩu',
    text: `Xin chào ${input.name},\nMã xác minh FixLink của bạn: ${input.code}\nMã có hiệu lực 5 phút, chỉ dùng một lần. Không chia sẻ mã với bất kỳ ai. Nếu không yêu cầu, hãy bỏ qua email này.`,
    html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#173d34"><h2>Đặt lại mật khẩu FixLink</h2><p>Xin chào ${escapeHtml(input.name)},</p><p>Mã xác minh của bạn:</p><p style="font-size:32px;font-weight:bold;letter-spacing:8px">${escapeHtml(input.code)}</p><p>Mã có hiệu lực <b>5 phút</b> và chỉ dùng một lần. Không chia sẻ mã với bất kỳ ai.</p><p>Nếu không yêu cầu, hãy bỏ qua email này.</p></div>`,
  });
}
export async function sendPasswordResetEmail(input: { email: string; name: string; link: string }): Promise<void> {
  if (!transporter || !env.MAIL_FROM) throw new Error('SMTP chưa được cấu hình');
  await transporter.sendMail({ from: env.MAIL_FROM, to: input.email,
    subject: '[FixLink] Đặt lại mật khẩu',
    text: `Xin chào ${input.name},\nMở liên kết để đặt lại mật khẩu: ${input.link}\nLiên kết có hiệu lực 15 phút và chỉ dùng một lần. Nếu không yêu cầu, bạn có thể bỏ qua email này.`,
    html: `<div style="font-family:Arial,sans-serif;color:#173d34;line-height:1.6"><h2>Đặt lại mật khẩu FixLink</h2><p>Xin chào ${escapeHtml(input.name)},</p><p><a href="${escapeHtml(input.link)}">Đặt mật khẩu mới</a></p><p>Liên kết có hiệu lực <b>15 phút</b> và chỉ dùng một lần.</p><p>Nếu không yêu cầu đặt lại mật khẩu, bạn có thể bỏ qua email này.</p></div>`,
  });
}
export async function sendPasswordChangedEmail(input: { email: string; name: string }): Promise<void> {
  if (!transporter || !env.MAIL_FROM) throw new Error('SMTP chưa được cấu hình');
  await transporter.sendMail({ from: env.MAIL_FROM, to: input.email, subject: '[FixLink] Mật khẩu đã được thay đổi',
    text: `Xin chào ${input.name},\nMật khẩu FixLink của bạn vừa được đặt lại. Các phiên đăng nhập trước đã bị vô hiệu hóa. Nếu bạn không thực hiện thao tác này, vui lòng liên hệ quản trị viên ngay.`,
  });
}
export async function sendAssignmentEmail(input: {email:string;name:string;title:string;body:string;notificationId:string}):Promise<void> {
  if (!transporter || !env.MAIL_FROM) throw new Error('SMTP chưa được cấu hình');
  const link = `${env.WEB_APP_URL.replace(/\/$/, '')}/app`;
  await transporter.sendMail({from:env.MAIL_FROM,to:input.email,
    messageId:`<dispatch-${input.notificationId}@fixlink.local>`,
    subject:`[FixLink] ${input.title}`,
    text:`Xin chào ${input.name},\n${input.body}\nXem chi tiết: ${link}`,
    html:`<div style="font-family:Arial,sans-serif;color:#173d34"><h2>${escapeHtml(input.title)}</h2><p>Xin chào ${escapeHtml(input.name)},</p><p>${escapeHtml(input.body)}</p><p><a href="${escapeHtml(link)}">Xem công việc trên FixLink</a></p></div>`});
}

export async function sendNewBookingEmail(input: BookingEmailInput): Promise<boolean> {
  if (!transporter || !env.MAIL_FROM) { console.info("Bỏ qua email booking vì SMTP chưa được cấu hình", { requestCode: input.requestCode, technicianEmail: input.technicianEmail }); return false; }
  const appLink = `${env.WEB_APP_URL.replace(/\/$/, "")}/app`;
  await transporter.sendMail({
    from: env.MAIL_FROM, to: input.technicianEmail, subject: `[FixLink] Đề nghị sửa chữa mới ${input.requestCode}`,
    text: `Xin chào ${input.technicianName}, bạn có đề nghị mới: ${input.requestTitle}. Thời gian ${formatDateTime(input.scheduledStartAt)} - ${formatDateTime(input.scheduledEndAt)}. Hạn phản hồi: ${formatDateTime(input.responseDeadlineAt)}. Đăng nhập để phản hồi: ${appLink}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#173d34"><h2>FixLink có đề nghị sửa chữa mới</h2><p>Xin chào <b>${escapeHtml(input.technicianName)}</b>,</p><p>Khách hàng đã chọn bạn cho yêu cầu sau:</p><div style="padding:16px;border:1px solid #dce8e3;border-radius:12px"><b>${escapeHtml(input.requestTitle)}</b><p>Mã yêu cầu: ${escapeHtml(input.requestCode)}</p><p>Thời gian: ${formatDateTime(input.scheduledStartAt)} – ${formatDateTime(input.scheduledEndAt)}</p><p>Khu vực: ${escapeHtml([input.district, input.city].filter(Boolean).join(", "))}</p><p>Hạn phản hồi: <b>${formatDateTime(input.responseDeadlineAt)}</b></p></div><p style="margin-top:20px"><a href="${appLink}" style="display:inline-block;padding:11px 18px;border-radius:8px;background:#176b52;color:white;text-decoration:none;font-weight:bold">Xem và phản hồi đề nghị</a></p><p style="color:#70817b;font-size:13px">Vì lý do bảo mật, bạn cần đăng nhập FixLink để chấp nhận hoặc từ chối.</p></div>`,
  });
  return true;
}

export async function sendBookingResponseEmail(input: BookingResponseEmailInput): Promise<boolean> {
  if (!transporter || !env.MAIL_FROM) {
    console.info("Bỏ qua email phản hồi booking vì SMTP chưa được cấu hình", { requestCode: input.requestCode, customerEmail: input.customerEmail, decision: input.decision });
    return false;
  }

  const accepted = input.decision === "ACCEPTED";
  const appLink = `${env.WEB_APP_URL.replace(/\/$/, "")}/app`;
  const subject = accepted
    ? `[FixLink] Kỹ thuật viên đã xác nhận lịch ${input.requestCode}`
    : `[FixLink] Kỹ thuật viên đã từ chối đề nghị ${input.requestCode}`;
  const resultText = accepted
    ? `${input.technicianName} đã chấp nhận lịch sửa chữa.`
    : `${input.technicianName} đã từ chối đề nghị.${input.rejectionReason ? ` Lý do: ${input.rejectionReason}.` : ""} Hệ thống sẽ mở công việc cho KTV phù hợp tự nhận hoặc tự phân công theo thời hạn.`;
  const resultHtml = accepted
    ? `<p>Kỹ thuật viên <b>${escapeHtml(input.technicianName)}</b> đã xác nhận lịch sửa chữa.</p>`
    : `<p>Kỹ thuật viên <b>${escapeHtml(input.technicianName)}</b> đã từ chối đề nghị.</p>${input.rejectionReason ? `<p>Lý do: <b>${escapeHtml(input.rejectionReason)}</b></p>` : ""}<p>Hệ thống sẽ mở công việc cho KTV phù hợp tự nhận hoặc tự phân công theo thời hạn.</p>`;

  await transporter.sendMail({
    from: env.MAIL_FROM,
    to: input.customerEmail,
    subject,
    text: `Xin chào ${input.customerName}, ${resultText} Yêu cầu: ${input.requestTitle} (${input.requestCode}). Thời gian: ${formatDateTime(input.scheduledStartAt)} - ${formatDateTime(input.scheduledEndAt)}. Xem chi tiết: ${appLink}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#173d34"><h2>${accepted ? "Lịch sửa chữa đã được xác nhận" : "Kỹ thuật viên đã từ chối đề nghị"}</h2><p>Xin chào <b>${escapeHtml(input.customerName)}</b>,</p>${resultHtml}<div style="padding:16px;border:1px solid #dce8e3;border-radius:12px"><b>${escapeHtml(input.requestTitle)}</b><p>Mã yêu cầu: ${escapeHtml(input.requestCode)}</p><p>Thời gian: ${formatDateTime(input.scheduledStartAt)} – ${formatDateTime(input.scheduledEndAt)}</p></div><p style="margin-top:20px"><a href="${appLink}" style="display:inline-block;padding:11px 18px;border-radius:8px;background:#176b52;color:white;text-decoration:none;font-weight:bold">Xem yêu cầu trên FixLink</a></p></div>`,
  });
  return true;
}
