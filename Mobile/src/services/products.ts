import type { InventoryItem, Paginated, ProductDetail, ProductImage, ProductSummary } from "@wabis/shared";
import type { Queryable } from "../data/db";
import type { FileStore } from "../data/files";

type ProductRow = {
  id: number;
  name: string;
  description: string;
  price_cents: number;
  admin_status: "active" | "inactive";
  availability: "available" | "sold_out";
  video_url: string | null;
};

type Urls = Pick<FileStore, "url">;

async function imageRows(db: Queryable, files: Urls, productId: number): Promise<ProductImage[]> {
  const rows = await db.all<{
    id: number;
    file_name: string;
    thumbnail_file_name: string;
    alt: string;
    is_primary: number;
    sort_order: number;
  }>(
    "SELECT id, file_name, thumbnail_file_name, alt, is_primary, sort_order FROM product_images WHERE product_id = ? ORDER BY sort_order, id",
    [productId],
  );
  return rows.map((image) => ({
    id: image.id,
    url: files.url(image.file_name),
    thumbnailUrl: files.url(image.thumbnail_file_name || image.file_name),
    alt: image.alt,
    isPrimary: Boolean(image.is_primary),
    sortOrder: image.sort_order,
  }));
}

async function categories(db: Queryable, productId: number): Promise<string[]> {
  const rows = await db.all<{ name: string }>(
    "SELECT c.name FROM categories c JOIN product_categories pc ON pc.category_id = c.id WHERE pc.product_id = ? ORDER BY c.name",
    [productId],
  );
  return rows.map((row) => row.name);
}

async function summary(db: Queryable, files: Urls, row: ProductRow): Promise<ProductSummary> {
  const [sizes, categoryNames, images] = await Promise.all([
    db.all<{ id: number; name: string }>("SELECT id, name FROM sizes WHERE product_id = ? ORDER BY name", [row.id]),
    categories(db, row.id),
    imageRows(db, files, row.id),
  ]);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    price: row.price_cents / 100,
    status: row.admin_status,
    availability: row.availability,
    categories: categoryNames,
    images,
    videoUrl: row.video_url,
    sizes,
  };
}

export interface ListOptions {
  publicOnly?: boolean;
  search?: string;
  category?: string;
  size?: string;
  minPrice?: number;
  maxPrice?: number;
  availability?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export async function listProducts(
  db: Queryable,
  files: Urls,
  options: ListOptions,
): Promise<Paginated<ProductSummary>> {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, options.pageSize ?? 12));
  const conditions = ["p.deleted_at IS NULL"];
  const params: Array<string | number> = [];
  if (options.publicOnly) conditions.push("p.admin_status = 'active'");
  if (options.search) {
    conditions.push("(p.name LIKE ? OR p.description LIKE ?)");
    params.push(`%${options.search}%`, `%${options.search}%`);
  }
  if (options.availability === "available" || options.availability === "sold_out") {
    conditions.push("p.availability = ?");
    params.push(options.availability);
  }
  if (options.category) {
    conditions.push(
      "EXISTS (SELECT 1 FROM product_categories pc JOIN categories c ON c.id = pc.category_id WHERE pc.product_id = p.id AND c.name = ?)",
    );
    params.push(options.category);
  }
  if (options.size) {
    conditions.push("EXISTS (SELECT 1 FROM sizes s WHERE s.product_id = p.id AND s.name = ?)");
    params.push(options.size);
  }
  if (typeof options.minPrice === "number" && Number.isFinite(options.minPrice)) {
    conditions.push("p.price_cents >= ?");
    params.push(Math.round(options.minPrice * 100));
  }
  if (typeof options.maxPrice === "number" && Number.isFinite(options.maxPrice)) {
    conditions.push("p.price_cents <= ?");
    params.push(Math.round(options.maxPrice * 100));
  }
  const where = conditions.join(" AND ");
  const total =
    (await db.get<{ count: number }>(`SELECT COUNT(*) AS count FROM products p WHERE ${where}`, params))?.count ?? 0;
  const orderBy =
    options.sort === "price_asc"
      ? "p.price_cents ASC"
      : options.sort === "price_desc"
        ? "p.price_cents DESC"
        : "p.updated_at DESC, p.id DESC";
  const rows = await db.all<ProductRow>(
    `SELECT p.* FROM products p WHERE ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
    [...params, pageSize, (page - 1) * pageSize],
  );
  const items = await Promise.all(rows.map((row) => summary(db, files, row)));
  return { items, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
}

export async function getProduct(
  db: Queryable,
  files: Urls,
  id: number,
  publicOnly = false,
): Promise<ProductDetail | null> {
  const row = await db.get<ProductRow>(
    `SELECT * FROM products WHERE id = ? AND deleted_at IS NULL ${publicOnly ? "AND admin_status = 'active'" : ""}`,
    [id],
  );
  if (!row) return null;
  const [base, variants, inventory] = await Promise.all([
    summary(db, files, row),
    db.all<{ id: number; name: string; price_cents: number | null }>(
      "SELECT id, name, price_cents FROM variants WHERE product_id = ? ORDER BY name",
      [id],
    ),
    db.all<Omit<InventoryItem, "isSoldOut">>(
      `SELECT MIN(i.id) AS id, i.size_id AS sizeId, s.name AS sizeName, SUM(i.quantity) AS quantity
       FROM inventory i LEFT JOIN sizes s ON s.id = i.size_id
       WHERE i.product_id = ? GROUP BY i.size_id ORDER BY s.name`,
      [id],
    ),
  ]);
  return {
    ...base,
    variants: variants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      price: variant.price_cents === null ? null : variant.price_cents / 100,
    })),
    inventory: inventory.map((item) => ({ ...item, isSoldOut: item.quantity === 0 })),
  };
}
