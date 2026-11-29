import multer from "multer";

import { AppError } from "../../shared/errors/app-error.js";

export const MAX_REQUEST_IMAGES = 5;
export const MAX_REQUEST_IMAGE_BYTES = 5 * 1024 * 1024;

const allowedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export const requestImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { files: MAX_REQUEST_IMAGES, fileSize: MAX_REQUEST_IMAGE_BYTES },
  fileFilter(_request, file, callback) {
    if (!allowedMimeTypes.has(file.mimetype)) {
      callback(new AppError(422, "INVALID_IMAGE_TYPE", "Chỉ chấp nhận ảnh JPG, PNG hoặc WebP"));
      return;
    }
    callback(null, true);
  },
}).array("images", MAX_REQUEST_IMAGES);

export function isValidImageContent(file: Express.Multer.File): boolean {
  const bytes = file.buffer;
  if (file.mimetype === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.mimetype === "image/png") return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (file.mimetype === "image/webp") return bytes.length >= 12 && bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP";
  return false;
}
