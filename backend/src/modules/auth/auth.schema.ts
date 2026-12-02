import { z } from "zod";

const normalizedEmailSchema = z
  .string()
  .trim()
  .max(254)
  .email()
  .transform((email) => email.toLowerCase());

const vietnamesePhoneSchema = z
  .string()
  .trim()
  .regex(/^(?:\+84|0)(?:3|5|7|8|9)\d{8}$/, "Số điện thoại không hợp lệ");

export const passwordSchema = z
  .string()
  .min(12, "Mật khẩu phải có ít nhất 12 ký tự")
  .max(128, "Mật khẩu quá dài")
  .superRefine((password, context) => {
    if (Buffer.byteLength(password, "utf8") > 72) {
      context.addIssue({
        code: "custom",
        message: "Mật khẩu không được vượt quá 72 byte khi sử dụng bcrypt",
      });
    }
  });

export const registerCustomerSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150),
    email: normalizedEmailSchema,
    phone: vietnamesePhoneSchema.optional(),
    password: passwordSchema,
    passwordConfirmation: z.string(),
  })
  .refine((data) => data.password === data.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "Xác nhận mật khẩu không khớp",
  });

export const registerTechnicianSchema = registerCustomerSchema.and(z.object({
  bio: z.string().trim().max(5000).optional(),
  experienceYears: z.coerce.number().int().min(0).max(60),
  serviceRadiusKm: z.coerce.number().min(1).max(100),
  baseLatitude: z.coerce.number().min(-90).max(90),
  baseLongitude: z.coerce.number().min(-180).max(180),
  baseAddressLine: z.string().trim().min(2).max(500),
  baseWard: z.string().trim().min(1).max(100),
  baseDistrict: z.string().trim().min(1).max(100),
  baseCity: z.string().trim().min(1).max(100),
  skillIds: z.array(z.string().regex(/^\d+$/)).min(1).max(20),
  workingDays: z.array(z.coerce.number().int().min(0).max(6)).min(1).max(7),
  workStartTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  workEndTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
})).superRefine((data, context) => {
  if (data.workEndTime <= data.workStartTime) context.addIssue({ code: "custom", path: ["workEndTime"], message: "Giờ kết thúc phải sau giờ bắt đầu" });
  if (new Set(data.skillIds).size !== data.skillIds.length) context.addIssue({ code: "custom", path: ["skillIds"], message: "Kỹ năng bị trùng" });
  if (new Set(data.workingDays).size !== data.workingDays.length) context.addIssue({ code: "custom", path: ["workingDays"], message: "Ngày làm việc bị trùng" });
});

export const loginSchema = z.object({
  email: normalizedEmailSchema,
  password: z.string().min(1).max(128),
});

export const forgotPasswordSchema = z.object({ email: normalizedEmailSchema });
export const verifyOtpSchema = z.object({ email: normalizedEmailSchema, code: z.string().regex(/^\d{6}$/, 'Mã OTP phải gồm 6 chữ số') });
export const resetPasswordSchema = z.object({
  token: z.string().min(1).max(1024),
  password: passwordSchema,
  passwordConfirmation: z.string().max(128),
}).refine(data => data.password === data.passwordConfirmation, {
  path: ['passwordConfirmation'], message: 'Xác nhận mật khẩu không khớp',
});
export const resetOtpPasswordSchema = z.object({
  resetToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password: passwordSchema, passwordConfirmation: z.string().max(128),
}).refine(data => data.password === data.passwordConfirmation, { path: ['passwordConfirmation'], message: 'Xác nhận mật khẩu không khớp' });

export type RegisterCustomerInput = z.infer<typeof registerCustomerSchema>;
export type RegisterTechnicianInput = z.infer<typeof registerTechnicianSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
