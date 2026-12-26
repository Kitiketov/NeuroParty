import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import sharp from "sharp";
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
    const updatedSettings = {
      writeSeconds: 60,
      modifierMode: "shared",
      gameMode: "classic",
      chaosMax: 65,
    };
    expect((await post(1, "settings", updatedSettings)).statusCode).toBe(403);
    expect(
      (await post(0, "settings", { ...updatedSettings, chaosMax: 66 }))
        .statusCode,
    ).toBe(400);
    const updated = await post(0, "settings", updatedSettings);
    expect(updated.statusCode).toBe(200);
    expect(updated.json().settings).toEqual(updatedSettings);
    expect((await post(0, "start")).statusCode).toBe(200);
    expect(
      (await post(0, "settings", { ...updatedSettings, gameMode: "chaos" }))
        .statusCode,
    ).toBe(409);
    const m = engine.get(r.code).match!;
    const longPrompt = "🎨".repeat(600);
    const tooLong = await post(0, "submit", {
      matchId: m.id,
      roundId: m.roundId,
      prompt: longPrompt + "🎨",
    });
    expect(tooLong.statusCode).toBe(400);
    for (let i = 0; i < 8; i++)
      expect(
        (
          await post(i, "submit", {
            matchId: m.id,
            roundId: m.roundId,
            prompt: i === 0 ? longPrompt : `Секрет игрока ${i}`,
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
    const gifUrl = `/api/rooms/${r.code}/matches/${m.id}/chains/0/gif`;
    const download = (cookie: string, url = gifUrl) =>
      app.inject({ url, headers: { cookie } });
    expect((await download(r.cookies[0])).statusCode).toBe(404);
    while (engine.get(r.code).phase === "WRITING") {
      m.deadlineAt = Date.now();
      engine.tick();
    }
    expect(engine.get(r.code).phase).toBe("REVEAL");
    expect((await download(r.cookies[0])).statusCode).toBe(404);
    for (let step = 1; step < m.order.length; step++)
      expect((await post(0, "next")).statusCode).toBe(200);
    expect((await download(rooms[1].cookies[0])).statusCode).toBe(401);
    expect(
      (await download(r.cookies[0], gifUrl.replace("/0/gif", "/1/gif")))
        .statusCode,
    ).toBe(404);
    const gif = await download(r.cookies[1]);
    expect(gif.statusCode).toBe(200);
    expect(gif.headers["content-type"]).toBe("image/gif");
    expect(gif.headers["content-disposition"]).toContain("chain-1.gif");
    expect(gif.headers["cache-control"]).toBe("private, no-store");
    const metadata = await sharp(gif.rawPayload, { animated: true }).metadata();
    expect(metadata.pages).toBe(m.order.length);
    expect(metadata.delay).toEqual([
      1400, 1400, 1400, 1400, 1400, 1400, 1400, 2400,
    ]);
    expect((await app.inject({ url: "/health" })).json()).toEqual({ ok: true });
  } finally {
    await app.close();
    for (const s of sockets) s.disconnect();
    rmSync(c.dataDir, { recursive: true, force: true });
  }
}, 30000);
