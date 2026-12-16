import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";

import { createTestLogger } from "../../test-utils/test-logger.js";
import {
  DatabaseSchemaTooNewError,
  openDaemonDatabase,
  type DaemonDatabase,
  type SchemaModule,
} from "./internal/daemon-database.js";

const tempDirs: string[] = [];
const openDbs: DaemonDatabase[] = [];

afterEach(() => {
  for (const db of openDbs.splice(0)) {
    try {
      db.close();
    } catch {
      // already closed
    }
  }
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeDbPath(prefix: string): { dir: string; file: string } {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return { dir, file: path.join(dir, "paseo.db") };
}

const itemsModule: SchemaModule = {
  name: "items",
  version: 1,
  minReaderVersion: 1,
  migrations: [
    {
      version: 1,
      up(sql) {
        sql.exec(
          "CREATE TABLE items (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE ON CONFLICT ROLLBACK, payload TEXT NOT NULL)",
        );
      },
    },
  ],
};

describe("Private Acceptance: SQLite daemon storage hardening", () => {
  it("initializes a brand-new database with incremental auto_vacuum, WAL mode, foreign keys, and hardened busy_timeout", () => {
    const { file } = makeDbPath("be03-fresh-");
    const db = openDaemonDatabase({ path: file, modules: [itemsModule], logger: createTestLogger() });
    openDbs.push(db);

    const pragmas = db.read((sql) => ({
      journal: sql.get<{ journal_mode: string }>("PRAGMA journal_mode")!.journal_mode,
      foreignKeys: sql.get<{ foreign_keys: number }>("PRAGMA foreign_keys")!.foreign_keys,
      autoVacuum: sql.get<{ auto_vacuum: number }>("PRAGMA auto_vacuum")!.auto_vacuum,
      busyTimeout: sql.get<{ timeout: number }>("PRAGMA busy_timeout")!.timeout,
    }));

    expect(pragmas.journal).toBe("wal");
    expect(pragmas.foreignKeys).toBe(1);
    expect(pragmas.autoVacuum).toBe(2); // INCREMENTAL
    expect(pragmas.busyTimeout).toBeGreaterThanOrEqual(5000);
  });

  it("opens a pre-existing auto_vacuum=NONE database without forcing a full vacuum or losing rows", () => {
    const { file } = makeDbPath("be03-legacy-");
    const legacy = new DatabaseSync(file);
    try {
      legacy.exec("CREATE TABLE legacy_rows (id INTEGER PRIMARY KEY, name TEXT NOT NULL)");
      legacy.prepare("INSERT INTO legacy_rows (name) VALUES (?)").run("keep-me");
      expect(legacy.prepare("PRAGMA auto_vacuum").get()).toEqual({ auto_vacuum: 0 });
    } finally {
      legacy.close();
    }

    const db = openDaemonDatabase({ path: file, modules: [itemsModule], logger: createTestLogger() });
    openDbs.push(db);
    const result = db.read((sql) => ({
      autoVacuum: sql.get<{ auto_vacuum: number }>("PRAGMA auto_vacuum")!.auto_vacuum,
      rows: sql.all<{ name: string }>("SELECT name FROM legacy_rows"),
    }));
    expect(result.autoVacuum).toBe(0);
    expect(result.rows).toEqual([{ name: "keep-me" }]);
  });

  it("refuses a database created by a newer daemon without mutating bytes or creating WAL sidecars", () => {
    const { dir, file } = makeDbPath("be03-newer-");
    const future = new DatabaseSync(file);
    try {
      future.exec("PRAGMA journal_mode = DELETE");
      future.exec(
        "CREATE TABLE schema_versions (module TEXT PRIMARY KEY, version INTEGER NOT NULL, min_reader_version INTEGER NOT NULL)",
      );
      future
        .prepare("INSERT INTO schema_versions (module, version, min_reader_version) VALUES (?, ?, ?)")
        .run("items", 2, 2);
    } finally {
      future.close();
    }

    const bytesBefore = readFileSync(file);
    expect(readdirSync(dir)).toEqual(["paseo.db"]);

    expect(() =>
      openDaemonDatabase({ path: file, modules: [itemsModule], logger: createTestLogger() }),
    ).toThrow(DatabaseSchemaTooNewError);

    expect(readdirSync(dir)).toEqual(["paseo.db"]);
    expect(readFileSync(file).equals(bytesBefore)).toBe(true);
  });

  it("preserves the original SQLite error when an outer transaction is auto-rolled back inside a nested savepoint", () => {
    const { file } = makeDbPath("be03-rollback-");
    const db = openDaemonDatabase({ path: file, modules: [itemsModule], logger: createTestLogger() });
    openDbs.push(db);

    db.write((sql) => {
      sql.run("INSERT INTO items (code, payload) VALUES (?, ?)", "dup", "first");
    });

    let caught: unknown;
    try {
      db.write((outer) => {
        outer.run("INSERT INTO items (code, payload) VALUES (?, ?)", "ok", "valid");
        // Nested write creates a savepoint; ON CONFLICT ROLLBACK rolls back the entire outer transaction.
        db.write((inner) => {
          inner.run("INSERT INTO items (code, payload) VALUES (?, ?)", "dup", "conflict");
        });
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    const message = (caught as Error).message;
    expect(message).not.toMatch(/no such savepoint/i);
    expect(message).toMatch(/UNIQUE|constraint/i);

    // Outer transaction was rolled back cleanly; database remains usable
    const rows = db.read((sql) => sql.all<{ code: string }>("SELECT code FROM items ORDER BY id"));
    expect(rows).toEqual([{ code: "dup" }]);
  });

  it("handles >300 distinct statements while protecting active iterators and recovers cleanly after statement errors", () => {
    const { file } = makeDbPath("be03-cache-");
    const db = openDaemonDatabase({ path: file, modules: [itemsModule], logger: createTestLogger() });
    openDbs.push(db);

    db.write((sql) => {
      sql.run("INSERT INTO items (code, payload) VALUES (?, ?)", "k1", "v1");
      sql.run("INSERT INTO items (code, payload) VALUES (?, ?)", "k2", "v2");
    });

    // Active iterator must survive hundreds of distinct queries on the same connection
    const seen: string[] = [];
    db.read((sql) => {
      const iter = sql.iterate<{ code: string }>("SELECT code FROM items ORDER BY id")[Symbol.iterator]();
      const first = iter.next();
      expect(first.done).toBe(false);
      seen.push(first.value.code);

      for (let i = 0; i < 320; i++) {
        const row = sql.get<{ n: number }>(`SELECT ${i} AS n`);
        expect(row?.n).toBe(i);
      }

      const second = iter.next();
      expect(second.done).toBe(false);
      seen.push(second.value.code);
      expect(iter.next().done).toBe(true);
    });
    expect(seen).toEqual(["k1", "k2"]);

    // Statement error must not poison subsequent execution of the same SQL
    expect(() =>
      db.write((sql) => {
        sql.run("INSERT INTO items (code, payload) VALUES (?, ?)", "k1", "dup");
      }),
    ).toThrow(/UNIQUE|constraint/i);

    db.write((sql) => {
      sql.run("INSERT INTO items (code, payload) VALUES (?, ?)", "k3", "v3");
    });
    const allCodes = db.read((sql) => sql.all<{ code: string }>("SELECT code FROM items ORDER BY id"));
    expect(allCodes.map((r) => r.code)).toEqual(["k1", "k2", "k3"]);
  });
});
