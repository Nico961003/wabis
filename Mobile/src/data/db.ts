export type Params = ReadonlyArray<string | number | null>;

export interface Queryable {
  run(sql: string, params?: Params): Promise<{ changes: number; lastId: number }>;
  all<T>(sql: string, params?: Params): Promise<T[]>;
  get<T>(sql: string, params?: Params): Promise<T | undefined>;
  exec(sql: string): Promise<void>;
}

export interface Database extends Queryable {
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
}

type RawConnection = {
  run(
    sql: string,
    params: unknown[],
    transaction: boolean,
    returnMode: string,
    isSQL92: boolean,
  ): Promise<{
    changes?: { changes?: number; lastId?: number };
  }>;
  query(sql: string, params: unknown[], isSQL92: boolean): Promise<{ values?: unknown[] }>;
  execute(sql: string, transaction: boolean, isSQL92: boolean): Promise<unknown>;
  beginTransaction(): Promise<unknown>;
  commitTransaction(): Promise<unknown>;
  rollbackTransaction(): Promise<unknown>;
};

export function createDatabase(connection: RawConnection): Database {
  let lock: Promise<unknown> = Promise.resolve();
  const raw: Queryable = {
    async run(sql, params = []) {
      const result = await connection.run(sql, [...params], false, "no", false);
      return { changes: result.changes?.changes ?? 0, lastId: result.changes?.lastId ?? 0 };
    },
    async all<T>(sql: string, params: Params = []) {
      const result = await connection.query(sql, [...params], false);
      return (result.values ?? []) as T[];
    },
    async get<T>(sql: string, params: Params = []) {
      return (await this.all<T>(sql, params))[0];
    },
    async exec(sql) {
      await connection.execute(sql, false, false);
    },
  };
  const serialize = <T>(work: () => Promise<T>): Promise<T> => {
    const next = lock.then(work, work);
    lock = next.catch(() => undefined);
    return next;
  };
  return {
    run: (sql, params) => serialize(() => raw.run(sql, params)),
    all: <T>(sql: string, params?: Params) => serialize(() => raw.all<T>(sql, params)),
    get: <T>(sql: string, params?: Params) => serialize(() => raw.get<T>(sql, params)),
    exec: (sql) => serialize(() => raw.exec(sql)),
    transaction: <T>(work: (tx: Queryable) => Promise<T>) =>
      serialize(async () => {
        await connection.beginTransaction();
        try {
          const result = await work(raw);
          await connection.commitTransaction();
          return result;
        } catch (error) {
          await connection.rollbackTransaction().catch(() => undefined);
          throw error;
        }
      }),
  };
}
