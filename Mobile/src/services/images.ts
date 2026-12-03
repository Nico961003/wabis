import type { Database, Queryable } from "../data/db";
import type { FileStore } from "../data/files";
import { ApiError } from "./errors";

export const MAX_PRODUCT_IMAGES = 5;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg"];

export interface ProcessedImage {
  full: Uint8Array;
  thumbnail: Uint8Array;
  originalName: string;
  alt?: string;
}

export function validateImageFile(file: { type: string; size: number; name: string }): void {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type))
    throw new ApiError("IMAGE_TYPE", "Solo se permiten imágenes PNG o JPG.");
  if (file.size > MAX_IMAGE_BYTES) throw new ApiError("IMAGE_SIZE", `La imagen ${file.name} supera el máximo de 5 MB.`);
}

export async function countProductImages(db: Queryable, productId: number): Promise<number> {
  return (
    (await db.get<{ count: number }>("SELECT COUNT(*) AS count FROM product_images WHERE product_id = ?", [productId]))
      ?.count ?? 0
  );
}

export async function saveProductImages(
  db: Database,
  files: FileStore,
  productId: number,
  images: ProcessedImage[],
): Promise<void> {
  const current = await countProductImages(db, productId);
  if (current + images.length > MAX_PRODUCT_IMAGES)
    throw new ApiError("IMAGE_LIMIT", "Cada producto admite hasta cinco imágenes.");
  const written: string[] = [];
  try {
    await db.transaction(async (tx) => {
      for (const [index, image] of images.entries()) {
        const id = crypto.randomUUID();
        const fileName = `${productId}/${id}.webp`;
        const thumbnailName = `${productId}/${id}-thumb.webp`;
        await files.write(fileName, image.full);
        written.push(fileName);
        await files.write(thumbnailName, image.thumbnail);
        written.push(thumbnailName);
        const position = current + index;
        await tx.run(
          "INSERT INTO product_images (product_id, file_name, thumbnail_file_name, original_name, alt, is_primary, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)",
          [
            productId,
            fileName,
            thumbnailName,
            image.originalName,
            image.alt ?? image.originalName,
            position === 0 ? 1 : 0,
            position,
          ],
        );
      }
    });
  } catch (error) {
    await Promise.all(written.map((path) => files.remove(path)));
    throw error;
  }
}
