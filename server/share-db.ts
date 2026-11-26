import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { Db } from '../src/share/service'

/** A file on this computer that answers like Cloudflare's database, to try sharing without it. */
export function localDb(file: string): Db & { close(): void } {
  const db = new DatabaseSync(file)
  db.exec(readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8'))
  return {
    prepare: (sql) => ({
      bind: (...values) => ({
        run: async () => db.prepare(sql).run(...values),
        first: async <T,>() => (db.prepare(sql).get(...values) as T | undefined) ?? null,
      }),
    }),
    close: () => db.close(),
  }
}
