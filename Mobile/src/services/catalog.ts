import { z } from "zod";
import type { ProductDetail } from "@wabis/shared";
import type { Database } from "../data/db";
import type { FileStore } from "../data/files";
import { recordAudit } from "./audit";
import { notFound, ApiError } from "./errors";
import { updateInventory as saveInventory } from "./inventory";
import { getProduct } from "./products";
import { isAllowedVideoHost, normalizeVideoUrl, type RedirectResolver } from "./videoUrl";

const id = z.coerce.number().int().positive();

const makeVideoUrl = (resolve?: RedirectResolver) =>
  z
    .string()
    .url()
    .max(1000)
    .refine(isAllowedVideoHost, "El video debe ser un enlace de TikTok o Instagram.")
    .transform(async (value, ctx) => {
      try {
        return await normalizeVideoUrl(value, resolve);
      } catch (error) {
        ctx.addIssue({
          code: "custom",
          message: error instanceof Error ? error.message : "Enlace de video inválido.",
          input: value,
        });
        return z.NEVER;
      }
    });

const makeSchemas = (resolve?: RedirectResolver) => {
  const videoUrl = makeVideoUrl(resolve).nullable().optional();
  const fields = {
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(5000),
    price: z.number().min(100).multipleOf(0.01),
    videoUrl,
    status: z.enum(["active", "inactive"]),
    availability: z.enum(["available", "sold_out"]),
    categoryNames: z.array(z.string().trim().min(1).max(80)),
  };
  return {
    create: z.object({
      ...fields,
      description: fields.description.default(""),
      status: fields.status.default("active"),
      availability: fields.availability.default("available"),
      categoryNames: fields.categoryNames.default([]),
    }),
    update: z.object(fields).partial(),
  };
};

export interface CatalogContext {
  db: Database;
  files: FileStore;
  resolveRedirect?: RedirectResolver;
}

const toCents = (price: number) => Math.round(price * 100);

async function requireProduct(ctx: CatalogContext, productId: number): Promise<ProductDetail> {
  const product = await getProduct(ctx.db, ctx.files, productId);
  if (!product) throw notFound();
  return product;
}

export async function createProduct(ctx: CatalogContext, input: unknown): Promise<ProductDetail> {
  const body = await makeSchemas(ctx.resolveRedirect).create.parseAsync(input);
  const productId = await ctx.db.transaction(async (tx) => {
    const created = await tx.run(
      "INSERT INTO products (name, description, price_cents, admin_status, availability, video_url) VALUES (?, ?, ?, ?, ?, ?)",
      [body.name, body.description, toCents(body.price), body.status, body.availability, body.videoUrl ?? null],
    );
    for (const categoryName of body.categoryNames) {
      await tx.run("INSERT OR IGNORE INTO categories (name) VALUES (?)", [categoryName]);
      const category = await tx.get<{ id: number }>("SELECT id FROM categories WHERE name = ?", [categoryName]);
      await tx.run("INSERT INTO product_categories (product_id, category_id) VALUES (?, ?)", [
        created.lastId,
        category!.id,
      ]);
    }
    await recordAudit(tx, created.lastId, "product.created", body);
    return created.lastId;
  });
  return requireProduct(ctx, productId);
}

export async function updateProduct(ctx: CatalogContext, rawId: unknown, input: unknown): Promise<ProductDetail> {
  const productId = id.parse(rawId);
  const body = await makeSchemas(ctx.resolveRedirect).update.parseAsync(input);
  const current = await ctx.db.get<{
    name: string;
    description: string;
    price_cents: number;
    admin_status: string;
    availability: string;
    video_url: string | null;
  }>("SELECT * FROM products WHERE id = ? AND deleted_at IS NULL", [productId]);
  if (!current) throw notFound();
  await ctx.db.transaction(async (tx) => {
    await tx.run(
      "UPDATE products SET name = ?, description = ?, price_cents = ?, admin_status = ?, availability = ?, video_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [
        body.name ?? current.name,
        body.description ?? current.description,
        body.price === undefined ? current.price_cents : toCents(body.price),
        body.status ?? current.admin_status,
        body.availability ?? current.availability,
        body.videoUrl === undefined ? current.video_url : body.videoUrl,
        productId,
      ],
    );
    await recordAudit(tx, productId, "product.updated", body);
  });
  return requireProduct(ctx, productId);
}

export async function setProductStatus(ctx: CatalogContext, rawId: unknown, input: unknown): Promise<ProductDetail> {
  const body = z
    .object({ status: z.enum(["active", "inactive"]), availability: z.enum(["available", "sold_out"]).optional() })
    .parse(input);
  const productId = id.parse(rawId);
  await ctx.db.transaction(async (tx) => {
    const result = await tx.run(
      "UPDATE products SET admin_status = ?, availability = COALESCE(?, availability), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL",
      [body.status, body.availability ?? null, productId],
    );
    if (result.changes === 0) throw notFound();
    await recordAudit(tx, productId, "product.status_changed", body);
  });
  return requireProduct(ctx, productId);
}

export async function updateProductInventory(
  ctx: CatalogContext,
  rawId: unknown,
  input: unknown,
): Promise<{ productId: number; availability: "available" | "sold_out"; product: ProductDetail }> {
  const productId = id.parse(rawId);
  const body = z
    .object({ sizeId: z.number().int().positive().nullable().default(null), quantity: z.number().int().min(0) })
    .parse(input);
  if (!(await ctx.db.get("SELECT id FROM products WHERE id = ? AND deleted_at IS NULL", [productId]))) throw notFound();
  const availability = await saveInventory(ctx.db, productId, body.sizeId, body.quantity);
  await recordAudit(ctx.db, productId, "inventory.updated", body);
  return { productId, availability, product: await requireProduct(ctx, productId) };
}

export async function listCategories(ctx: CatalogContext): Promise<Array<{ id: number; name: string }>> {
  return ctx.db.all("SELECT id, name FROM categories ORDER BY name");
}

export async function createCategory(ctx: CatalogContext, input: unknown): Promise<{ id: number; name: string }> {
  const name = z.string().trim().min(1).max(80).parse(input);
  const result = await ctx.db.run("INSERT INTO categories (name) VALUES (?)", [name]);
  return { id: result.lastId, name };
}

export async function deleteCategory(ctx: CatalogContext, rawId: unknown): Promise<void> {
  const categoryId = id.parse(rawId);
  const used = await ctx.db.get("SELECT 1 AS used FROM product_categories WHERE category_id = ?", [categoryId]);
  const result = used ? { changes: 0 } : await ctx.db.run("DELETE FROM categories WHERE id = ?", [categoryId]);
  if (result.changes === 0)
    throw new ApiError("CATEGORY_IN_USE", "La categoría no existe o está asociada a productos.");
}

export async function createSize(
  ctx: CatalogContext,
  rawId: unknown,
  input: unknown,
): Promise<{ id: number; name: string }> {
  const productId = id.parse(rawId);
  const name = z.string().trim().min(1).max(40).parse(input);
  const result = await ctx.db.run("INSERT INTO sizes (product_id, name) VALUES (?, ?)", [productId, name]);
  return { id: result.lastId, name };
}

export async function createVariant(
  ctx: CatalogContext,
  rawId: unknown,
  input: unknown,
): Promise<{ id: number; name: string; price: number | null }> {
  const productId = id.parse(rawId);
  const body = z
    .object({
      name: z.string().trim().min(1).max(80),
      price: z.number().min(100).multipleOf(0.01).nullable().optional(),
    })
    .parse(input);
  const result = await ctx.db.run("INSERT INTO variants (product_id, name, price_cents) VALUES (?, ?, ?)", [
    productId,
    body.name,
    body.price === null || body.price === undefined ? null : toCents(body.price),
  ]);
  return { id: result.lastId, name: body.name, price: body.price ?? null };
}

export async function deleteImage(
  ctx: CatalogContext,
  rawProductId: unknown,
  rawImageId: unknown,
): Promise<ProductDetail> {
  const productId = id.parse(rawProductId);
  const imageId = id.parse(rawImageId);
  const image = await ctx.db.get<{ file_name: string; thumbnail_file_name: string; is_primary: number }>(
    "SELECT file_name, thumbnail_file_name, is_primary FROM product_images WHERE id = ? AND product_id = ?",
    [imageId, productId],
  );
  if (!image) throw notFound("Imagen no encontrada.");
  await Promise.all([ctx.files.remove(image.file_name), ctx.files.remove(image.thumbnail_file_name)]);
  await ctx.db.transaction(async (tx) => {
    await tx.run("DELETE FROM product_images WHERE id = ?", [imageId]);
    if (image.is_primary)
      await tx.run(
        "UPDATE product_images SET is_primary = 1 WHERE id = (SELECT id FROM product_images WHERE product_id = ? ORDER BY sort_order, id LIMIT 1)",
        [productId],
      );
  });
  return requireProduct(ctx, productId);
}

export async function updateImage(
  ctx: CatalogContext,
  rawProductId: unknown,
  rawImageId: unknown,
  input: unknown,
): Promise<ProductDetail> {
  const productId = id.parse(rawProductId);
  const imageId = id.parse(rawImageId);
  const body = z
    .object({
      isPrimary: z.boolean().optional(),
      sortOrder: z.number().int().min(0).optional(),
      alt: z.string().max(200).optional(),
    })
    .parse(input);
  await ctx.db.transaction(async (tx) => {
    if (body.isPrimary) await tx.run("UPDATE product_images SET is_primary = 0 WHERE product_id = ?", [productId]);
    const result = await tx.run(
      "UPDATE product_images SET is_primary = COALESCE(?, is_primary), sort_order = COALESCE(?, sort_order), alt = COALESCE(?, alt) WHERE id = ? AND product_id = ?",
      [
        body.isPrimary === undefined ? null : Number(body.isPrimary),
        body.sortOrder ?? null,
        body.alt ?? null,
        imageId,
        productId,
      ],
    );
    if (result.changes === 0) throw notFound("Imagen no encontrada.");
  });
  return requireProduct(ctx, productId);
}

export async function deleteProduct(ctx: CatalogContext, rawId: unknown): Promise<void> {
  const productId = id.parse(rawId);
  await ctx.db.transaction(async (tx) => {
    const result = await tx.run(
      "UPDATE products SET admin_status = 'inactive', deleted_at = CURRENT_TIMESTAMP, delete_after = datetime('now', '+7 days'), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL",
      [productId],
    );
    if (result.changes === 0) throw notFound();
    await recordAudit(tx, productId, "product.deleted", { deleteAfterDays: 7 });
  });
}

export async function restoreProduct(ctx: CatalogContext, rawId: unknown): Promise<ProductDetail> {
  const productId = id.parse(rawId);
  await ctx.db.transaction(async (tx) => {
    const result = await tx.run(
      "UPDATE products SET admin_status = 'active', deleted_at = NULL, delete_after = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NOT NULL AND delete_after > CURRENT_TIMESTAMP",
      [productId],
    );
    if (result.changes === 0)
      throw new ApiError("NOT_FOUND_OR_EXPIRED", "El producto no existe o ya expiró su periodo de recuperación.");
    await recordAudit(tx, productId, "product.restored");
  });
  return requireProduct(ctx, productId);
}

export async function listDeletedProducts(
  ctx: CatalogContext,
): Promise<Array<{ id: number; name: string; deletedAt: string; deleteAfter: string }>> {
  return ctx.db.all(
    "SELECT id, name, deleted_at AS deletedAt, delete_after AS deleteAfter FROM products WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC",
  );
}

export async function listHistory(
  ctx: CatalogContext,
): Promise<Array<{ id: number; productId: number | null; action: string; details: string; createdAt: string }>> {
  return ctx.db.all(
    "SELECT id, product_id AS productId, action, details, created_at AS createdAt FROM audit_log ORDER BY id DESC LIMIT 100",
  );
}
