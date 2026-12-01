import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";
import { db } from "../db/database.js";
import { config } from "../config.js";

export const MAX_PRODUCT_IMAGES = 5;

export function countProductImages(productId: number): number {
  return (
    db.prepare("SELECT COUNT(*) AS count FROM product_images WHERE product_id = ?").get(productId) as {
      count: number;
    }
  ).count;
}

export async function saveProductImages(
  productId: number,
  images: Array<{ buffer: Buffer; originalName: string; alt?: string }>,
): Promise<void> {
  const current = countProductImages(productId);
  const productDir = path.join(config.uploadDir, String(productId));
  await fs.mkdir(productDir, { recursive: true });
  const insert = db.prepare(
    "INSERT INTO product_images (product_id, file_name, thumbnail_file_name, original_name, alt, is_primary, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  for (const [index, image] of images.entries()) {
    const id = crypto.randomUUID();
    const fileName = `${id}.webp`;
    const thumbnailName = `${id}-thumb.webp`;
    await sharp(image.buffer).rotate().webp({ quality: 86 }).toFile(path.join(productDir, fileName));
    await sharp(image.buffer)
      .rotate()
      .resize({ width: 480, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toFile(path.join(productDir, thumbnailName));
    const position = current + index;
    insert.run(
      productId,
      `${productId}/${fileName}`,
      `${productId}/${thumbnailName}`,
      image.originalName,
      image.alt ?? image.originalName,
      position === 0 ? 1 : 0,
      position,
    );
  }
}
