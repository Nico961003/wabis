import type { Paginated, ProductDetail, ProductSummary } from "@wabis/shared";
import { getRuntime } from "./data/runtime";
import * as catalog from "./services/catalog";
import { exportBackup, importBackup } from "./services/backup";
import { cleanExpiredProducts } from "./services/cleanup";
import { shareFile } from "./services/device";
import { toApiError, notFound } from "./services/errors";
import { processImageFile } from "./services/imageProcessing";
import { MAX_PRODUCT_IMAGES, countProductImages, saveProductImages } from "./services/images";
import { VIDEO_CAPTURE_COUNT, captureVideoFrames } from "./services/videoCapture";
import { getProduct as loadProduct, listProducts } from "./services/products";

async function call<T>(work: (ctx: catalog.CatalogContext) => Promise<T>): Promise<T> {
  try {
    return await work(await getRuntime());
  } catch (error) {
    throw new Error(toApiError(error).message, { cause: error });
  }
}

const number = (value: string | null) => (value === null || value === "" ? undefined : Number(value));

export function getProducts(params: URLSearchParams): Promise<Paginated<ProductSummary>> {
  return call(({ db, files }) =>
    listProducts(db, files, {
      publicOnly: true,
      search: params.get("search") ?? undefined,
      category: params.get("category") ?? undefined,
      size: params.get("size") ?? undefined,
      minPrice: number(params.get("minPrice")),
      maxPrice: number(params.get("maxPrice")),
      sort: params.get("sort") ?? undefined,
      availability: params.get("availability") ?? undefined,
      page: Number(params.get("page")) || 1,
      pageSize: Number(params.get("pageSize")) || 12,
    }),
  );
}

export function getProduct(id: string): Promise<ProductDetail> {
  return call(async ({ db, files }) => {
    const product = await loadProduct(db, files, Number(id), true);
    if (!product) throw notFound();
    return product;
  });
}

export function getAdminProducts(): Promise<Paginated<ProductSummary>> {
  return call(({ db, files }) => listProducts(db, files, { publicOnly: false, page: 1, pageSize: 50 }));
}

export function getAdminProduct(id: string): Promise<ProductDetail> {
  return call(async ({ db, files }) => {
    const product = await loadProduct(db, files, Number(id));
    if (!product) throw notFound();
    return product;
  });
}

export function getDeletedProducts() {
  return call(catalog.listDeletedProducts);
}

export function restoreProduct(id: number): Promise<ProductDetail> {
  return call((ctx) => catalog.restoreProduct(ctx, id));
}

export function deleteProduct(id: number): Promise<void> {
  return call((ctx) => catalog.deleteProduct(ctx, id));
}

export function getHistory() {
  return call(catalog.listHistory);
}

export function setProductStatus(
  id: number,
  status: "active" | "inactive",
  availability?: "available" | "sold_out",
): Promise<ProductDetail> {
  return call((ctx) => catalog.setProductStatus(ctx, id, { status, availability }));
}

export function createProduct(input: {
  name: string;
  description: string;
  price: number;
  videoUrl?: string | null;
}): Promise<ProductDetail & { captureWarning?: string }> {
  return call(async (ctx) => {
    const product = await catalog.createProduct(ctx, input);
    if (!product.videoUrl) return product;
    try {
      return await captureFromVideo(ctx, product.id, product.name, product.videoUrl);
    } catch (error) {
      console.error(error);
      return {
        ...product,
        captureWarning: `El producto se creó, pero no se pudieron capturar imágenes del video: ${toApiError(error).message}`,
      };
    }
  });
}

async function captureFromVideo(
  ctx: catalog.CatalogContext,
  productId: number,
  name: string,
  videoUrl: string,
): Promise<ProductDetail> {
  const slots = Math.min(VIDEO_CAPTURE_COUNT, MAX_PRODUCT_IMAGES - (await countProductImages(ctx.db, productId)));
  if (slots <= 0) throw new Error("El producto ya tiene el máximo de cinco imágenes.");
  const frames = await captureVideoFrames(videoUrl, slots);
  const processed = [];
  for (const [index, frame] of frames.entries())
    processed.push({ ...(await processImageFile(frame)), alt: `${name} - captura ${index + 1}` });
  await saveProductImages(ctx.db, ctx.files, productId, processed);
  return (await loadProduct(ctx.db, ctx.files, productId))!;
}

export function captureVideoImages(productId: number): Promise<ProductDetail> {
  return call(async (ctx) => {
    const product = await loadProduct(ctx.db, ctx.files, productId);
    if (!product) throw notFound();
    if (!product.videoUrl) throw new Error("El producto no tiene video.");
    return captureFromVideo(ctx, productId, product.name, product.videoUrl);
  });
}

export function updateProduct(
  id: number,
  input: { name?: string; description?: string; price?: number; videoUrl?: string | null },
): Promise<ProductDetail> {
  return call((ctx) => catalog.updateProduct(ctx, id, input));
}

export function uploadImages(productId: number, files: FileList | File[]): Promise<ProductDetail> {
  return call(async (ctx) => {
    if (!(await loadProduct(ctx.db, ctx.files, productId))) throw notFound();
    const processed = [];
    for (const file of Array.from(files)) processed.push(await processImageFile(file));
    await saveProductImages(ctx.db, ctx.files, productId, processed);
    const product = await loadProduct(ctx.db, ctx.files, productId);
    return product!;
  });
}

export function deleteImage(productId: number, imageId: number): Promise<ProductDetail> {
  return call((ctx) => catalog.deleteImage(ctx, productId, imageId));
}

export function updateImage(
  productId: number,
  imageId: number,
  input: { isPrimary?: boolean; sortOrder?: number; alt?: string },
): Promise<ProductDetail> {
  return call((ctx) => catalog.updateImage(ctx, productId, imageId, input));
}

export function updateInventory(
  productId: number,
  sizeId: number | null,
  quantity: number,
): Promise<{ product: ProductDetail }> {
  return call((ctx) => catalog.updateProductInventory(ctx, productId, { sizeId, quantity }));
}

export function getCategories() {
  return call(catalog.listCategories);
}

export function createCategory(name: string): Promise<{ id: number; name: string }> {
  return call((ctx) => catalog.createCategory(ctx, name));
}

export function deleteCategory(id: number): Promise<void> {
  return call((ctx) => catalog.deleteCategory(ctx, id));
}

export function createSize(productId: number, name: string) {
  return call((ctx) => catalog.createSize(ctx, productId, name));
}

export function createVariant(productId: number, name: string, price: number | null) {
  return call((ctx) => catalog.createVariant(ctx, productId, { name, price }));
}

export function runCleanup(): Promise<number> {
  return call(({ db, files }) => cleanExpiredProducts(db, files));
}

export function exportCatalogBackup(): Promise<void> {
  return call(async ({ db, files }) => {
    const bytes = await exportBackup(db, files);
    const date = new Date().toISOString().slice(0, 10);
    await shareFile(bytes, `wabis-respaldo-${date}.zip`, "Respaldo del catálogo Wabis");
  });
}

export function importCatalogBackup(file: File): Promise<{ products: number; images: number }> {
  return call(async ({ db, files }) => importBackup(db, files, await file.arrayBuffer()));
}
