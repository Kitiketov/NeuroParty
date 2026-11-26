import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { io as client, type Socket } from "socket.io-client";
import { createApp } from "../server/app.js";
import { config, until } from "./helpers.js";
it("HTTP и 16 Socket.IO клиентов: сессии, изоляция комнат, приватные изображения, reconnect", async () => {
  const c = config();
  const { app, engine } = await createApp(c);
  const sockets: Socket[] = [];
  try {
    await app.listen({ port: 0, host: "127.0.0.1" });
    const addr = app.server.address() as { port: number };
    const rooms: { code: string; cookies: string[]; ids: string[] }[] = [];
    for (let j = 0; j < 2; j++) {
      const result = await app.inject({
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: `Хост ${j}`, avatarId: 0 },
      });
      expect(result.statusCode).toBe(200);
      const room = {
        code: result.json().code,
        cookies: [String(result.headers["set-cookie"]).split(";")[0]],
        ids: [result.json().selfId],
      };
      for (let i = 1; i < 8; i++) {
        const joined = await app.inject({
          method: "POST",
          url: `/api/rooms/${room.code}/join`,
          payload: { nickname: `Игрок ${i}`, avatarId: i },
        });
        room.cookies.push(String(joined.headers["set-cookie"]).split(";")[0]);
        room.ids.push(joined.json().selfId);
      }
      rooms.push(room);
      for (let i = 0; i < 8; i++) {
        const socket = client(`http://127.0.0.1:${addr.port}`, {
          auth: { code: room.code },
          extraHeaders: { Cookie: room.cookies[i] },
          transports: ["websocket"],
        });
        socket.on("state:update", (v) => {
          expect(v.code).toBe(room.code);
          expect(v.selfId).toBe(room.ids[i]);
        });
        sockets.push(socket);
      }
    }
    await until(() => sockets.every((s) => s.connected));
    expect([...engine.connections.values()].filter((n) => n > 0)).toHaveLength(
      16,
    );
    const r = rooms[0];
    const post = async (
      i: number,
      type: string,
      body: Record<string, unknown> = {},
    ) =>
      app.inject({
        method: "POST",
        url: `/api/rooms/${r.code}/commands`,
        headers: { cookie: r.cookies[i] },
        payload: {
          type,
          commandId: randomUUID(),
          expectedVersion: engine.get(r.code).version,
          ...body,
        },
      });
    expect((await post(1, "start")).statusCode).toBe(403);
    expect((await post(0, "start")).statusCode).toBe(200);
    const m = engine.get(r.code).match!;
    for (let i = 0; i < 8; i++)
      expect(
        (
          await post(i, "submit", {
            matchId: m.id,
            roundId: m.roundId,
            prompt: `Секрет игрока ${i}`,
          })
        ).statusCode,
      ).toBe(200);
    await until(() => m.round === 2);
    const view = await app.inject({
      url: `/api/rooms/${r.code}/state`,
      headers: { cookie: r.cookies[0] },
    });
    expect(view.headers["cache-control"]).toBe("private, no-store");
    const dto = view.json();
    expect(JSON.stringify(dto)).not.toContain("Секрет игрока");
    expect(JSON.stringify(dto)).not.toContain("effectivePrompt");
    const image = dto.ownTask.inputImageId;
    expect(
      (
        await app.inject({
          url: `/api/images/${image}`,
          headers: { cookie: r.cookies[0] },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          url: `/api/images/${image}`,
          headers: { cookie: r.cookies[1] },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          url: `/api/images/${image}`,
          headers: { cookie: rooms[1].cookies[0] },
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/rooms/${r.code}/commands`,
          headers: { cookie: r.cookies[0], origin: "https://evil.invalid" },
          payload: { type: "abort", commandId: randomUUID() },
        })
      ).statusCode,
    ).toBe(403);
    const assignment = dto.ownTask;
    sockets[0].disconnect();
    sockets[0].connect();
    await until(() => sockets[0].connected);
    const restored = await app.inject({
      url: `/api/rooms/${r.code}/state`,
      headers: { cookie: r.cookies[0] },
    });
    expect(restored.json().ownTask).toEqual(assignment);
    expect((await app.inject({ url: "/health" })).json()).toEqual({ ok: true });
  } finally {
    await app.close();
    for (const s of sockets) s.disconnect();
    rmSync(c.dataDir, { recursive: true, force: true });
  }
}, 30000);
