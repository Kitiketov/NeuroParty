import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync, unlinkSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Room } from "./model.js";
import type { GenerationConfiguration } from "./generation-settings.js";
export class Store {
  db: DatabaseSync;
  constructor(public dir: string) {
    mkdirSync(join(dir, "images"), { recursive: true });
    this.db = new DatabaseSync(join(dir, "game.sqlite"));
    this.db
      .exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY); INSERT OR IGNORE INTO schema_version VALUES(1);
 CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY,code TEXT NOT NULL UNIQUE,state TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS images (id TEXT PRIMARY KEY,room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,created_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS match_archive (id TEXT PRIMARY KEY,room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,state TEXT NOT NULL,created_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS generation_settings (id INTEGER PRIMARY KEY CHECK(id IN (1,2)), state TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS generation_mode (id INTEGER PRIMARY KEY CHECK(id=1), demo INTEGER NOT NULL CHECK(demo IN (0,1)));`);
  }
  loadGenerationMode() {
    const row = this.db
      .prepare("SELECT demo FROM generation_mode WHERE id=1")
      .get();
    return row && row.demo === 1;
  }
  saveGenerationMode(demo: boolean) {
    this.db
      .prepare(
        "INSERT INTO generation_mode VALUES (1,?) ON CONFLICT(id) DO UPDATE SET demo=excluded.demo",
      )
      .run(Number(demo));
  }
  loadGeneration(demo: boolean): GenerationConfiguration | undefined {
    const row = this.db
      .prepare("SELECT state FROM generation_settings WHERE id=?")
      .get(demo ? 2 : 1);
    return row && JSON.parse(row.state as string);
  }
  saveGeneration(demo: boolean, settings: GenerationConfiguration) {
    this.db
      .prepare(
        "INSERT INTO generation_settings VALUES(?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state",
      )
      .run(demo ? 2 : 1, JSON.stringify(settings));
  }
  load(): Room[] {
    return this.db
      .prepare("SELECT state FROM rooms")
      .all()
      .map((r) => JSON.parse(r.state as string));
  }
  save(room: Room) {
    this.db
      .prepare(
        "INSERT INTO rooms(id,code,state) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state",
      )
      .run(room.id, room.code, JSON.stringify(room));
  }
  image(id: string) {
    return this.db.prepare("SELECT room_id FROM images WHERE id=?").get(id);
  }
  saveImage(room: Room, id: string) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare("INSERT INTO images VALUES(?,?,?)")
        .run(id, room.id, Date.now());
      this.save(room);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  archive(room: Room) {
    if (room.match)
      this.db
        .prepare("INSERT OR IGNORE INTO match_archive VALUES(?,?,?,?)")
        .run(room.match.id, room.id, JSON.stringify(room.match), Date.now());
  }
  remove(room: Room) {
    const images = this.db
      .prepare("SELECT id FROM images WHERE room_id=?")
      .all(room.id);
    this.db.prepare("DELETE FROM rooms WHERE id=?").run(room.id);
    for (const row of images) this.removeFile(row.id as string);
  }
  removeFile(id: string) {
    try {
      unlinkSync(join(this.dir, "images", `${id}.png`));
    } catch {
      /* Already removed or not written. */
    }
  }
  cleanupImages(cutoff: number, keep: Set<string>) {
    for (const row of this.db
      .prepare("SELECT id FROM images WHERE created_at<?")
      .all(cutoff)) {
      if (!keep.has(row.id as string)) {
        this.removeFile(row.id as string);
        this.db.prepare("DELETE FROM images WHERE id=?").run(row.id);
      }
    }
    this.db.prepare("DELETE FROM match_archive WHERE created_at<?").run(cutoff);
    const known = new Set(
      this.db
        .prepare("SELECT id FROM images")
        .all()
        .map((r) => `${r.id}.png`),
    );
    for (const file of readdirSync(join(this.dir, "images")))
      if (!known.has(file))
        try {
          const path = join(this.dir, "images", file);
          if (statSync(path).mtimeMs < cutoff) unlinkSync(path);
        } catch {}
  }
  health() {
    this.db.prepare("SELECT 1").get();
  }
  close() {
    this.db.close();
  }
}
