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

export const loginSchema = z.object({
  email: normalizedEmailSchema,
  password: z.string().min(1).max(128),
});

export type RegisterCustomerInput = z.infer<typeof registerCustomerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
