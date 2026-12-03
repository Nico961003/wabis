import JSZip from "jszip";
import type { Database, Queryable } from "../data/db";
import type { FileStore } from "../data/files";
import { BACKUP_TABLES } from "../data/schema";
import { ApiError } from "./errors";

export const BACKUP_FORMAT = "wabis-backup";
export const BACKUP_VERSION = 1;
const CATALOG_FILE = "catalogo.json";
const IMAGE_PATH = /^\d+\/[A-Za-z0-9-]+\.webp$/;
const COLUMN_NAME = /^[a-z_]+$/;

type Row = Record<string, string | number | null>;
type BackupDocument = {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  tables: Record<(typeof BACKUP_TABLES)[number], Row[]>;
};

export async function exportBackup(db: Queryable, files: FileStore): Promise<Uint8Array> {
  const tables = {} as BackupDocument["tables"];
  for (const table of BACKUP_TABLES) tables[table] = await db.all<Row>(`SELECT * FROM ${table} ORDER BY rowid`);
  const document: BackupDocument = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    tables,
  };
  const zip = new JSZip();
  zip.file(CATALOG_FILE, JSON.stringify(document), { compression: "DEFLATE" });
  for (const image of tables.product_images) {
    for (const name of [image.file_name, image.thumbnail_file_name]) {
      if (typeof name !== "string" || !IMAGE_PATH.test(name)) continue;
      const data = await files.read(name).catch(() => null);
      if (data) zip.file(`uploads/${name}`, data, { compression: "STORE" });
    }
  }
  return zip.generateAsync({ type: "uint8array" });
}

async function readDocument(zip: JSZip): Promise<BackupDocument> {
  const entry = zip.file(CATALOG_FILE);
  if (!entry) throw new ApiError("BACKUP_INVALID", "El archivo no es un respaldo de Wabis.");
  let document: BackupDocument;
  try {
    document = JSON.parse(await entry.async("string")) as BackupDocument;
  } catch {
    throw new ApiError("BACKUP_INVALID", "El respaldo está dañado.");
  }
  if (document.format !== BACKUP_FORMAT) throw new ApiError("BACKUP_INVALID", "El archivo no es un respaldo de Wabis.");
  if (document.version !== BACKUP_VERSION)
    throw new ApiError("BACKUP_VERSION", "La versión del respaldo no es compatible con esta app.");
  for (const table of BACKUP_TABLES) {
    const rows = document.tables?.[table];
    if (!Array.isArray(rows)) throw new ApiError("BACKUP_INVALID", `Falta la tabla ${table} en el respaldo.`);
    for (const row of rows) {
      if (typeof row !== "object" || row === null)
        throw new ApiError("BACKUP_INVALID", `Datos inválidos en la tabla ${table}.`);
      for (const [column, value] of Object.entries(row)) {
        if (!COLUMN_NAME.test(column) || !(value === null || typeof value === "string" || typeof value === "number"))
          throw new ApiError("BACKUP_INVALID", `Datos inválidos en la tabla ${table}.`);
      }
    }
  }
  return document;
}

export async function importBackup(
  db: Database,
  files: FileStore,
  data: Uint8Array | ArrayBuffer,
): Promise<{ products: number; images: number }> {
  const zip = await JSZip.loadAsync(data).catch(() => {
    throw new ApiError("BACKUP_INVALID", "El archivo no es un respaldo válido.");
  });
  const document = await readDocument(zip);
  const imagePaths: string[] = [];
  for (const image of document.tables.product_images) {
    for (const name of [image.file_name, image.thumbnail_file_name]) {
      if (typeof name !== "string" || !IMAGE_PATH.test(name))
        throw new ApiError("BACKUP_INVALID", "El respaldo contiene rutas de imagen inválidas.");
      if (!zip.file(`uploads/${name}`)) throw new ApiError("BACKUP_INVALID", `Falta la imagen ${name} en el respaldo.`);
      imagePaths.push(name);
    }
  }
  const columns: Record<string, Set<string>> = {};
  for (const table of BACKUP_TABLES) {
    const info = await db.all<{ name: string }>(`PRAGMA table_info(${table})`);
    columns[table] = new Set(info.map((column) => column.name));
    for (const row of document.tables[table])
      for (const column of Object.keys(row))
        if (!columns[table].has(column)) throw new ApiError("BACKUP_INVALID", `Columna desconocida en ${table}.`);
  }

  const previous = new Set(await files.list());
  const incoming = new Set(imagePaths);
  for (const name of incoming) await files.write(name, await zip.file(`uploads/${name}`)!.async("uint8array"));
  try {
    await db.transaction(async (tx) => {
      for (const table of [...BACKUP_TABLES].reverse()) await tx.run(`DELETE FROM ${table}`);
      for (const table of BACKUP_TABLES) {
        for (const row of document.tables[table]) {
          const names = Object.keys(row);
          if (names.length === 0) continue;
          await tx.run(
            `INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`,
            names.map((name) => row[name]),
          );
        }
      }
      await tx.run("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded', '1')");
    });
  } catch (error) {
    await Promise.all([...incoming].filter((name) => !previous.has(name)).map((name) => files.remove(name)));
    throw error instanceof ApiError ? error : new ApiError("BACKUP_FAILED", "No se pudo restaurar el respaldo.");
  }
  await Promise.all([...previous].filter((name) => !incoming.has(name)).map((name) => files.remove(name)));
  return { products: document.tables.products.length, images: document.tables.product_images.length };
}
