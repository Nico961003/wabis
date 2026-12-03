import { ApiError } from "./errors";
import { validateImageFile, type ProcessedImage } from "./images";

const FULL_MAX_SIDE = 1200;
const FULL_QUALITY = 0.8;
const THUMBNAIL_WIDTH = 480;
const THUMBNAIL_QUALITY = 0.75;

async function encodeWebp(bitmap: ImageBitmap, width: number, height: number, quality: number): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new ApiError("IMAGE_PROCESSING", "No se pudo procesar la imagen.");
  context.drawImage(bitmap, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
  if (!blob || blob.type !== "image/webp") throw new ApiError("IMAGE_PROCESSING", "No se pudo comprimir la imagen.");
  return new Uint8Array(await blob.arrayBuffer());
}

export async function processImageFile(file: File): Promise<ProcessedImage> {
  validateImageFile(file);
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new ApiError("IMAGE_PROCESSING", `No se pudo leer la imagen ${file.name}.`);
  });
  try {
    const scale = Math.min(1, FULL_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const full = await encodeWebp(
      bitmap,
      Math.round(bitmap.width * scale),
      Math.round(bitmap.height * scale),
      FULL_QUALITY,
    );
    const thumbScale = Math.min(1, THUMBNAIL_WIDTH / bitmap.width);
    const thumbnail = await encodeWebp(
      bitmap,
      Math.round(bitmap.width * thumbScale),
      Math.round(bitmap.height * thumbScale),
      THUMBNAIL_QUALITY,
    );
    return { full, thumbnail, originalName: file.name };
  } finally {
    bitmap.close();
  }
}
