import { describe, expect, it } from "vitest";
import { exportBackup, importBackup } from "./backup";
import {
  createCategory,
  createProduct,
  deleteCategory,
  deleteImage,
  deleteProduct,
  listDeletedProducts,
  restoreProduct,
  setProductStatus,
  updateImage,
  updateProduct,
  updateProductInventory,
} from "./catalog";
import { cleanExpiredProducts } from "./cleanup";
import { MAX_PRODUCT_IMAGES, saveProductImages, validateImageFile } from "./images";
import { getProduct, listProducts } from "./products";
import { seedIfEmpty } from "../data/seed";
import { createTestContext, createTestDatabase, createMemoryFiles, fakeImage } from "../test/helpers";

const valid = { name: "Maxi Test", description: "Descripción", price: 350 };

describe("products", () => {
  it("creates products with price rules and categories", async () => {
    const ctx = await createTestContext();
    const product = await createProduct(ctx, { ...valid, categoryNames: ["Maxisudaderas"] });
    expect(product.price).toBe(350);
    expect(product.categories).toEqual(["Maxisudaderas"]);
    await expect(createProduct(ctx, { ...valid, price: 99.99 })).rejects.toThrow();
    await expect(createProduct(ctx, { ...valid, price: 100.123 })).rejects.toThrow();
    await expect(createProduct(ctx, { ...valid, name: "x" })).rejects.toThrow();
  });

  it("rejects video links from unsupported domains and normalizes TikTok URLs", async () => {
    const ctx = await createTestContext();
    await expect(createProduct(ctx, { ...valid, videoUrl: "https://example.com/video" })).rejects.toThrow();
    const created = await createProduct(ctx, {
      ...valid,
      videoUrl: "https://www.tiktok.com/@kary.oly/video/123?lang=es",
    });
    expect(created.videoUrl).toBe("https://www.tiktok.com/@kary.oly/video/123");
  });

  it("does not reset status or availability when editing other fields", async () => {
    const ctx = await createTestContext();
    const product = await createProduct(ctx, valid);
    await setProductStatus(ctx, product.id, { status: "inactive", availability: "sold_out" });
    const updated = await updateProduct(ctx, product.id, { name: "Nuevo nombre" });
    expect(updated.name).toBe("Nuevo nombre");
    expect(updated.status).toBe("inactive");
    expect(updated.availability).toBe("sold_out");
  });

  it("hides inactive products from the public list but keeps sold out ones", async () => {
    const ctx = await createTestContext();
    const a = await createProduct(ctx, valid);
    const b = await createProduct(ctx, { ...valid, name: "Agotada" });
    const c = await createProduct(ctx, { ...valid, name: "Inactiva" });
    await setProductStatus(ctx, b.id, { status: "active", availability: "sold_out" });
    await setProductStatus(ctx, c.id, { status: "inactive" });
    const publicIds = (await listProducts(ctx.db, ctx.files, { publicOnly: true })).items.map((item) => item.id);
    expect(publicIds).toContain(a.id);
    expect(publicIds).toContain(b.id);
    expect(publicIds).not.toContain(c.id);
    expect(await getProduct(ctx.db, ctx.files, c.id, true)).toBeNull();
    expect((await listProducts(ctx.db, ctx.files, { publicOnly: false })).total).toBe(3);
  });

  it("filters, searches and sorts", async () => {
    const ctx = await createTestContext();
    await createProduct(ctx, { ...valid, name: "Rosa", price: 500 });
    await createProduct(ctx, { ...valid, name: "Negra", price: 300 });
    const sorted = await listProducts(ctx.db, ctx.files, { sort: "price_asc" });
    expect(sorted.items.map((item) => item.name)).toEqual(["Negra", "Rosa"]);
    expect((await listProducts(ctx.db, ctx.files, { search: "ros" })).items).toHaveLength(1);
    expect((await listProducts(ctx.db, ctx.files, { minPrice: 400 })).items).toHaveLength(1);
  });
});

describe("inventory", () => {
  it("marks sold out at zero and restores availability when stock returns", async () => {
    const ctx = await createTestContext();
    const product = await createProduct(ctx, valid);
    const zero = await updateProductInventory(ctx, product.id, { sizeId: null, quantity: 0 });
    expect(zero.availability).toBe("sold_out");
    const positive = await updateProductInventory(ctx, product.id, { sizeId: null, quantity: 2 });
    expect(positive.availability).toBe("available");
    expect(positive.product.inventory).toEqual([
      expect.objectContaining({ sizeId: null, quantity: 2, isSoldOut: false }),
    ]);
  });

  it("rejects negative stock", async () => {
    const ctx = await createTestContext();
    const product = await createProduct(ctx, valid);
    await expect(updateProductInventory(ctx, product.id, { sizeId: null, quantity: -1 })).rejects.toThrow();
  });
});

describe("categories", () => {
  it("does not delete a category used by a product", async () => {
    const ctx = await createTestContext();
    await createProduct(ctx, { ...valid, categoryNames: ["Usada"] });
    const free = await createCategory(ctx, "Libre");
    await deleteCategory(ctx, free.id);
    const used = (await ctx.db.get<{ id: number }>("SELECT id FROM categories WHERE name = 'Usada'"))!;
    await expect(deleteCategory(ctx, used.id)).rejects.toThrow("asociada a productos");
  });
});

describe("images", () => {
  it("validates formats and size", () => {
    expect(() => validateImageFile({ type: "image/gif", size: 10, name: "a.gif" })).toThrow();
    expect(() => validateImageFile({ type: "image/png", size: 6 * 1024 * 1024, name: "a.png" })).toThrow();
    expect(() => validateImageFile({ type: "image/jpeg", size: 1024, name: "a.jpg" })).not.toThrow();
  });

  it("stores up to five images, first one primary, and rejects more", async () => {
    const ctx = await createTestContext();
    const product = await createProduct(ctx, valid);
    await saveProductImages(ctx.db, ctx.files, product.id, [fakeImage("1.jpg"), fakeImage("2.jpg")]);
    await saveProductImages(ctx.db, ctx.files, product.id, [
      fakeImage("3.jpg"),
      fakeImage("4.jpg"),
      fakeImage("5.jpg"),
    ]);
    await expect(saveProductImages(ctx.db, ctx.files, product.id, [fakeImage("6.jpg")])).rejects.toThrow("cinco");
    const loaded = (await getProduct(ctx.db, ctx.files, product.id))!;
    expect(loaded.images).toHaveLength(MAX_PRODUCT_IMAGES);
    expect(loaded.images.filter((image) => image.isPrimary)).toHaveLength(1);
    expect(loaded.images[0].isPrimary).toBe(true);
    expect(loaded.images[0].url.endsWith(".webp")).toBe(true);
    expect(ctx.files.entries.size).toBe(10);
  });

  it("changes the primary image and removes files on delete, promoting another primary", async () => {
    const ctx = await createTestContext();
    const product = await createProduct(ctx, valid);
    await saveProductImages(ctx.db, ctx.files, product.id, [fakeImage("1.jpg"), fakeImage("2.jpg")]);
    const [first, second] = (await getProduct(ctx.db, ctx.files, product.id))!.images;
    const changed = await updateImage(ctx, product.id, second.id, { isPrimary: true });
    expect(changed.images.find((image) => image.id === second.id)?.isPrimary).toBe(true);
    expect(changed.images.find((image) => image.id === first.id)?.isPrimary).toBe(false);
    const afterDelete = await deleteImage(ctx, product.id, second.id);
    expect(afterDelete.images).toHaveLength(1);
    expect(afterDelete.images[0].isPrimary).toBe(true);
    expect(ctx.files.entries.size).toBe(2);
  });
});

describe("deletion and cleanup", () => {
  it("soft deletes, restores within seven days and purges expired products with their files", async () => {
    const ctx = await createTestContext();
    const product = await createProduct(ctx, valid);
    await saveProductImages(ctx.db, ctx.files, product.id, [fakeImage()]);
    await deleteProduct(ctx, product.id);
    expect(await getProduct(ctx.db, ctx.files, product.id)).toBeNull();
    expect(await listDeletedProducts(ctx)).toHaveLength(1);
    expect(await cleanExpiredProducts(ctx.db, ctx.files)).toBe(0);
    const restored = await restoreProduct(ctx, product.id);
    expect(restored.status).toBe("active");

    await deleteProduct(ctx, product.id);
    await ctx.db.run("UPDATE products SET delete_after = datetime('now', '-1 minute') WHERE id = ?", [product.id]);
    await expect(restoreProduct(ctx, product.id)).rejects.toThrow("expiró");
    expect(await cleanExpiredProducts(ctx.db, ctx.files)).toBe(1);
    expect(ctx.files.entries.size).toBe(0);
    expect(await cleanExpiredProducts(ctx.db, ctx.files)).toBe(0);
    expect(await ctx.db.get("SELECT id FROM products WHERE id = ?", [product.id])).toBeUndefined();
  });
});

describe("seed", () => {
  it("is idempotent and creates five demo products once", async () => {
    const db = await createTestDatabase();
    expect(await seedIfEmpty(db)).toBe(true);
    expect(await seedIfEmpty(db)).toBe(false);
    expect((await db.get<{ count: number }>("SELECT COUNT(*) AS count FROM products"))?.count).toBe(5);
    await db.run("DELETE FROM products");
    expect(await seedIfEmpty(db)).toBe(false);
  });
});

describe("backup", () => {
  it("round-trips the catalog and its images", async () => {
    const source = await createTestContext();
    const product = await createProduct(source, { ...valid, categoryNames: ["Cat"] });
    await saveProductImages(source.db, source.files, product.id, [fakeImage("a.jpg"), fakeImage("b.jpg")]);
    await updateProductInventory(source, product.id, { sizeId: null, quantity: 3 });
    const zip = await exportBackup(source.db, source.files);

    const target = await createTestContext();
    await createProduct(target, { ...valid, name: "Se reemplaza" });
    target.files.entries.set("1/viejo.webp", new Uint8Array([9]));
    const result = await importBackup(target.db, target.files, zip);
    expect(result).toEqual({ products: 1, images: 2 });
    const restored = await listProducts(target.db, target.files, {});
    expect(restored.items.map((item) => item.name)).toEqual(["Maxi Test"]);
    const detail = (await getProduct(target.db, target.files, restored.items[0].id))!;
    expect(detail.images).toHaveLength(2);
    expect(detail.inventory[0].quantity).toBe(3);
    expect([...target.files.entries.keys()].sort()).toEqual([...source.files.entries.keys()].sort());
  });

  it("rejects invalid files without touching the data", async () => {
    const ctx = await createTestContext();
    await createProduct(ctx, valid);
    await expect(importBackup(ctx.db, ctx.files, new Uint8Array([1, 2, 3]))).rejects.toThrow();
    const JSZip = (await import("jszip")).default;
    const bad = new JSZip();
    bad.file("catalogo.json", JSON.stringify({ format: "otro", version: 1 }));
    await expect(importBackup(ctx.db, ctx.files, await bad.generateAsync({ type: "uint8array" }))).rejects.toThrow(
      "respaldo de Wabis",
    );
    expect((await listProducts(ctx.db, ctx.files, {})).total).toBe(1);
  });

  it("keeps the existing catalog when a backup cannot be applied", async () => {
    const source = await createTestContext();
    await createProduct(source, valid);
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(await exportBackup(source.db, source.files));
    const document = JSON.parse(await zip.file("catalogo.json")!.async("string"));
    document.tables.products[0].price_cents = 5;
    zip.file("catalogo.json", JSON.stringify(document));
    const target = await createTestContext();
    await createProduct(target, { ...valid, name: "Original" });
    await expect(
      importBackup(target.db, createMemoryFiles(), await zip.generateAsync({ type: "uint8array" })),
    ).rejects.toThrow();
    expect((await listProducts(target.db, target.files, {})).items.map((item) => item.name)).toEqual(["Original"]);
  });
});
