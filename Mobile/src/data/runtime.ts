import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";
import { createDatabase, type Database } from "./db";
import { createCapacitorFileStore, type FileStore } from "./files";
import { migrate } from "./schema";
import { seedIfEmpty } from "./seed";
import { cleanExpiredProducts } from "../services/cleanup";

export interface Runtime {
  db: Database;
  files: FileStore;
}

let runtime: Promise<Runtime> | undefined;

async function init(): Promise<Runtime> {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  const connection = await sqlite.createConnection("wabis", false, "no-encryption", 1, false);
  await connection.open();
  const db = createDatabase(connection as unknown as Parameters<typeof createDatabase>[0]);
  await db.exec("PRAGMA foreign_keys = ON;");
  await migrate(db);
  const files = await createCapacitorFileStore();
  await seedIfEmpty(db);
  await cleanExpiredProducts(db, files).catch((error: unknown) => console.error(error));
  return { db, files };
}

export function getRuntime(): Promise<Runtime> {
  runtime ??= init();
  return runtime;
}
