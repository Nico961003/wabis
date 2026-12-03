import BetterSqlite3 from "better-sqlite3";
import { createDatabase, type Database } from "../data/db";
import type { FileStore } from "../data/files";
import { migrate } from "../data/schema";
import type { CatalogContext } from "../services/catalog";

export function createMemoryFiles(): FileStore & { entries: Map<string, Uint8Array> } {
  const entries = new Map<string, Uint8Array>();
  return {
    entries,
    async write(path, data) {
      entries.set(path, data);
    },
    async read(path) {
      const data = entries.get(path);
      if (!data) throw new Error("not found");
      return data;
    },
    async remove(path) {
      entries.delete(path);
    },
    async removeAll() {
      entries.clear();
    },
    async list() {
      return [...entries.keys()];
    },
    url: (path) => `file://${path}`,
  };
}

export async function createTestDatabase(): Promise<Database> {
  const sqlite = new BetterSqlite3(":memory:");
  sqlite.pragma("foreign_keys = ON");
  const db = createDatabase({
    async run(sql, params) {
      const result = sqlite.prepare(sql).run(...params);
      return { changes: { changes: result.changes, lastId: Number(result.lastInsertRowid) } };
    },
    async query(sql, params) {
      return { values: sqlite.prepare(sql).all(...params) };
    },
    async execute(sql) {
      sqlite.exec(sql);
    },
    async beginTransaction() {
      sqlite.exec("BEGIN");
    },
    async commitTransaction() {
      sqlite.exec("COMMIT");
    },
    async rollbackTransaction() {
      sqlite.exec("ROLLBACK");
    },
  });
  await migrate(db);
  return db;
}

export async function createTestContext(): Promise<CatalogContext & { files: ReturnType<typeof createMemoryFiles> }> {
  const files = createMemoryFiles();
  return {
    db: await createTestDatabase(),
    files,
    resolveRedirect: async () => ({ status: 404, location: null }),
  };
}

export const fakeImage = (name = "foto.jpg") => ({
  full: new Uint8Array([1, 2, 3]),
  thumbnail: new Uint8Array([4, 5]),
  originalName: name,
});
