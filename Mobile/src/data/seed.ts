import type { Database } from "./db";
import { recordAudit } from "../services/audit";

const DEMO_PRODUCTS = [
  [
    "Maxi Nube Rosa",
    "Maxisudadera amplia y suave para un look cómodo.",
    49900,
    "https://www.tiktok.com/@kary.oly/video/7701168685112692020",
  ],
  ["Maxi Cozy Lavanda", "Diseño oversized en tono lavanda.", 54900, null],
  ["Maxi Estrella Negra", "Maxisudadera negra con detalle estampado.", 59900, null],
  ["Maxi Pastel Menta", "Color menta y corte amplio para todos los días.", 49900, null],
  ["Maxi Teddy Beige", "Textura cálida y silueta relajada.", 64900, null],
] as const;

export function seedIfEmpty(db: Database): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (await tx.get("SELECT value FROM app_meta WHERE key = 'seeded'")) return false;
    const existing = await tx.get<{ count: number }>("SELECT COUNT(*) AS count FROM products");
    const empty = !existing || existing.count === 0;
    if (empty) {
      for (const [name, description, price, video] of DEMO_PRODUCTS) {
        const product = await tx.run(
          "INSERT INTO products (name, description, price_cents, availability, video_url) VALUES (?, ?, ?, 'available', ?)",
          [name, description, price, video],
        );
        const category = name.includes("Teddy") ? "Teddy" : "Maxisudaderas";
        await tx.run("INSERT OR IGNORE INTO categories (name) VALUES (?)", [category]);
        const categoryRow = await tx.get<{ id: number }>("SELECT id FROM categories WHERE name = ?", [category]);
        await tx.run("INSERT INTO product_categories (product_id, category_id) VALUES (?, ?)", [
          product.lastId,
          categoryRow!.id,
        ]);
        const color = await tx.run("INSERT INTO colors (product_id, name, hex) VALUES (?, 'General', NULL)", [
          product.lastId,
        ]);
        await tx.run("INSERT INTO inventory (product_id, color_id, size_id, quantity) VALUES (?, ?, NULL, 5)", [
          product.lastId,
          color.lastId,
        ]);
        await recordAudit(tx, product.lastId, "product.created", { name, seed: true });
      }
    }
    await tx.run("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded', '1')");
    return empty;
  });
}
