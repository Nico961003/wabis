import type { Database, Queryable } from "../data/db";
import { deriveProductAvailability } from "./availability";

export async function recalculateAvailability(db: Queryable, productId: number): Promise<"available" | "sold_out"> {
  const quantities = (
    await db.all<{ quantity: number }>("SELECT quantity FROM inventory WHERE product_id = ?", [productId])
  ).map((row) => row.quantity);
  const availability = deriveProductAvailability(quantities);
  await db.run(
    "UPDATE products SET availability = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL",
    [availability, productId],
  );
  return availability;
}

async function stockColorId(db: Queryable, productId: number): Promise<number> {
  const existing = await db.get<{ id: number }>("SELECT id FROM colors WHERE product_id = ? ORDER BY id LIMIT 1", [
    productId,
  ]);
  if (existing) return existing.id;
  return (await db.run("INSERT INTO colors (product_id, name, hex) VALUES (?, 'General', NULL)", [productId])).lastId;
}

export function updateInventory(
  db: Database,
  productId: number,
  sizeId: number | null,
  quantity: number,
): Promise<"available" | "sold_out"> {
  return db.transaction(async (tx) => {
    const colorId = await stockColorId(tx, productId);
    await tx.run("DELETE FROM inventory WHERE product_id = ? AND size_id IS ? AND color_id <> ?", [
      productId,
      sizeId,
      colorId,
    ]);
    const updated = await tx.run(
      "UPDATE inventory SET quantity = ? WHERE product_id = ? AND color_id = ? AND size_id IS ?",
      [quantity, productId, colorId, sizeId],
    );
    if (updated.changes === 0)
      await tx.run("INSERT INTO inventory (product_id, color_id, size_id, quantity) VALUES (?, ?, ?, ?)", [
        productId,
        colorId,
        sizeId,
        quantity,
      ]);
    return recalculateAvailability(tx, productId);
  });
}
