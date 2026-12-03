import type { Database } from "../data/db";
import type { FileStore } from "../data/files";

export async function cleanExpiredProducts(db: Database, files: FileStore): Promise<number> {
  const products = await db.all<{ id: number }>(
    "SELECT id FROM products WHERE deleted_at IS NOT NULL AND delete_after <= CURRENT_TIMESTAMP",
  );
  for (const product of products) {
    const images = await db.all<{ file_name: string; thumbnail_file_name: string }>(
      "SELECT file_name, thumbnail_file_name FROM product_images WHERE product_id = ?",
      [product.id],
    );
    await Promise.all(
      images.flatMap((image) => [
        files.remove(image.file_name),
        image.thumbnail_file_name ? files.remove(image.thumbnail_file_name) : Promise.resolve(),
      ]),
    );
    await db.run("DELETE FROM products WHERE id = ?", [product.id]);
  }
  return products.length;
}
