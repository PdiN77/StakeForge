import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { count } from 'drizzle-orm';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema.js';

export type Db = BetterSQLite3Database<typeof schema>;

const MIGRATIONS = fileURLToPath(new URL('../../drizzle', import.meta.url));

export const DEFAULT_SPORTS = [
  'Futebol',
  'Basquete',
  'Tênis',
  'Vôlei',
  'Futebol americano',
  'Beisebol',
  'Hóquei no gelo',
  'MMA',
  'Boxe',
  'eSports',
  'Fórmula 1',
  'Corrida de cavalos',
  'Handebol',
  'Rugby',
  'Golfe',
  'Tênis de mesa',
  'Críquete',
  'Ciclismo',
];

export const DEFAULT_SETTINGS = {
  language: 'pt-BR',
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo',
  oddsFormat: 'decimal',
  defaultCurrency: 'BRL',
  theme: 'dark',
  dateFormat: 'dd/MM/yyyy',
  numberFormat: 'pt-BR',
  voidBreaksStreak: false,
} as const;

/** Guarda a conexão atual; permite reabrir o banco após restaurar um arquivo .db. */
export class Store {
  sqlite!: Database.Database;
  db!: Db;
  constructor(readonly path: string) {
    this.open();
  }

  open(): void {
    if (this.path !== ':memory:') mkdirSync(dirname(this.path), { recursive: true });
    this.sqlite = new Database(this.path);
    this.sqlite.pragma('journal_mode = WAL');
    this.sqlite.pragma('foreign_keys = ON');
    this.db = drizzle(this.sqlite, { schema });
    migrate(this.db, { migrationsFolder: MIGRATIONS });
    this.seedDefaults();
  }

  close(): void {
    this.sqlite.close();
  }

  /** Seed inicial: esportes mais comuns (só quando a tabela está vazia). */
  seedDefaults(): void {
    const [{ n } = { n: 0 }] = this.db.select({ n: count() }).from(schema.sports).all();
    if (n === 0) {
      this.db
        .insert(schema.sports)
        .values(DEFAULT_SPORTS.map((name) => ({ name })))
        .run();
    }
  }

  /** Apaga todos os dados de todas as tabelas. */
  wipe(): void {
    const tables = Object.values(schema.TABLES).reverse();
    this.sqlite.transaction(() => {
      for (const t of tables) this.db.delete(t).run();
      this.db.delete(schema.idempotencyKeys).run();
      this.sqlite.prepare('DELETE FROM sqlite_sequence').run();
    })();
  }
}

export { schema };
