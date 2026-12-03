import type { Queryable } from "../data/db";

export async function recordAudit(
  db: Queryable,
  productId: number | null,
  action: string,
  details: unknown = {},
): Promise<void> {
  await db.run("INSERT INTO audit_log (product_id, action, details) VALUES (?, ?, ?)", [
    productId,
    action,
    JSON.stringify(details),
  ]);
}
