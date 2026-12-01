import { db } from "../db/database.js";
import { deriveProductAvailability } from "./availability.js";

export function recalculateAvailability(productId: number): "available" | "sold_out" {
  const quantities = (
    db.prepare("SELECT quantity FROM inventory WHERE product_id = ?").all(productId) as Array<{ quantity: number }>
  ).map((row) => row.quantity);
  const availability = deriveProductAvailability(quantities);
  db.prepare(
    "UPDATE products SET availability = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL",
  ).run(availability, productId);
  return availability;
}

function stockColorId(productId: number): number {
  const existing = db.prepare("SELECT id FROM colors WHERE product_id = ? ORDER BY id LIMIT 1").get(productId) as
    | { id: number }
    | undefined;
  if (existing) return existing.id;
  return Number(
    db.prepare("INSERT INTO colors (product_id, name, hex) VALUES (?, 'General', NULL)").run(productId).lastInsertRowid,
  );
}

export function updateInventory(productId: number, sizeId: number | null, quantity: number): "available" | "sold_out" {
  return db.transaction(() => {
    const colorId = stockColorId(productId);
    db.prepare("DELETE FROM inventory WHERE product_id = ? AND size_id IS ? AND color_id <> ?").run(
      productId,
      sizeId,
      colorId,
    );
    const updated = db
      .prepare("UPDATE inventory SET quantity = ? WHERE product_id = ? AND color_id = ? AND size_id IS ?")
      .run(quantity, productId, colorId, sizeId);
    if (updated.changes === 0)
      db.prepare("INSERT INTO inventory (product_id, color_id, size_id, quantity) VALUES (?, ?, ?, ?)").run(
        productId,
        colorId,
        sizeId,
        quantity,
      );
    return recalculateAvailability(productId);
  })();
}
