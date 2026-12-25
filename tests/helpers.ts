import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readConfig } from "../server/config.js";
import { Store } from "../server/store.js";
import { Engine } from "../server/engine.js";
import type { Player, Room } from "../server/model.js";
import { randomUUID } from "node:crypto";
export function config() {
  process.env.DEMO_MODE = "true";
  process.env.IMAGE_PROVIDER = "mock";
  process.env.TEXT_PROVIDER = "mock";
  return {
    ...readConfig(),
    imageKey: "test-image-key",
    textKey: "test-text-key",
    dataDir: mkdtempSync(join(tmpdir(), "neurogartik-test-")),
    createSecret: "",
    cookieSecure: false,
  };
}
export function setup(n = 3, rng = () => 0.1) {
  const c = config(),
    store = new Store(c.dataDir);
  let time = 1_000_000;
  const engine = new Engine(store, c, () => time, rng);
  const { room, player } = engine.create("Игрок 1", 0, "Тест");
  for (let i = 1; i < n; i++) engine.join(room, `Игрок ${i + 1}`, i);
  const cmd = (
    type: string,
    body: Record<string, unknown> = {},
    p: Player = player,
    r: Room = room,
  ) =>
    engine.command(r, p, type, {
      commandId: randomUUID(),
      expectedVersion: r.version,
      ...body,
    });
  return {
    c,
    store,
    engine,
    room,
    player,
    cmd,
    setTime: (t: number) => {
      time = t;
    },
    close: () => {
      store.close();
      rmSync(c.dataDir, { recursive: true, force: true });
    },
  };
}
export async function until(test: () => boolean, timeout = 20000) {
  const start = Date.now();
  while (!test()) {
    if (Date.now() - start > timeout) throw new Error("Timed out");
    await new Promise((r) => setTimeout(r, 10));
  }
}
