import { rmSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { MockImage, MockText } from "../server/ai.js";
import { createApp } from "../server/app.js";
import { GenerationSettings } from "../server/generation-settings.js";
import { JobQueue } from "../server/queue.js";
import { config, setup, until } from "./helpers.js";

const profile = (id: string, model = id) => ({
  id,
  name: id,
  kind: "openai",
  base: `https://${id}.example/v1`,
  model,
  size: "1024x1024",
  timeoutMs: 100,
  apiKey: `key-${id}`,
});

it("Демосервер сохраняет реальные API отдельно, игра продолжает использовать заглушки", async () => {
  const c = config();
  const { app, engine, queue } = await createApp(c);
  const fetcher = vi.fn(async () => {
    throw Error("Демосервер вызвал внешний API");
  });
  vi.stubGlobal("fetch", fetcher);
  try {
    const url = "/api/admin/generation?profile=live";
    expect((await app.inject({ url })).statusCode).toBe(403);
    const login = await app.inject({
      method: "POST",
      url: "/api/admin/login",
      payload: { code: process.env.ADMIN_CODE || "NeuroParty" },
    });
    const headers = {
      cookie: String(login.headers["set-cookie"]).split(";")[0],
    };
    const before = await app.inject({ url: "/api/admin/generation", headers });
    const saved = await app.inject({
      method: "POST",
      url,
      headers,
      payload: {
        revision: 0,
        mode: "auto",
        text: [],
        image: [profile("configured")],
      },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().image[0]).toMatchObject({
      model: "configured",
      hasKey: true,
    });
    expect(saved.body).not.toContain("key-configured");
    const after = await app.inject({ url: "/api/admin/generation", headers });
    expect(after.json()).toEqual(before.json());
    expect(
      new GenerationSettings(engine.store, { ...c, demo: false }).view(),
    ).toEqual(saved.json());

    const { room, player } = engine.create("Ведущий", 0, "Демо");
    engine.join(room, "Игрок 2", 1);
    engine.join(room, "Игрок 3", 2);
    engine.command(room, player, "start", {
      commandId: "start",
      expectedVersion: room.version,
    });
    const [turn] = engine.current(room);
    engine.submit(turn, "Демо");
    queue.pump();
    await until(() => turn.status === "success");
    expect(turn.metadata?.imageProvider).toBe("mock");
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    await app.close();
    rmSync(c.dataDir, { recursive: true, force: true });
  }
});

it("Текст и изображение переключаются по своим спискам, отказ по содержанию завершает ход", async () => {
  const s = setup();
  s.c.demo = false;
  const settings = new GenerationSettings(s.store, s.c);
  const view = settings.update({
    revision: 0,
    mode: "fallback",
    text: [profile("text-first"), profile("text-second")],
    image: [profile("image-first"), profile("image-second")],
  });
  expect(JSON.stringify(view)).not.toContain("key-text-first");
  expect(new GenerationSettings(s.store, s.c).view()).toEqual(view);
  expect(
    new GenerationSettings(s.store, { ...s.c, demo: true }).view().revision,
  ).toBe(0);
  const q = new JobQueue(
    s.engine,
    { text: new MockText(), image: new MockImage() },
    settings,
  );
  const bytes = await new MockImage().generate(
    "test",
    new AbortController().signal,
  );
  const calls: string[] = [];
  let rejected = false;
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push(body.model);
    if (body.model === "text-first")
      return Response.json({ error: {} }, { status: 503 });
    if (body.model === "text-second")
      return Response.json({
        choices: [{ message: { content: '{"prompt":"Новый промпт"}' } }],
      });
    if (rejected)
      return Response.json(
        { error: { code: "content_policy_violation" } },
        { status: 400 },
      );
    if (body.model === "image-first") return new Promise<Response>(() => {});
    expect(body.prompt).toBe("Новый промпт");
    return Response.json({ data: [{ b64_json: bytes.toString("base64") }] });
  });
  try {
    s.cmd("start");
    const [first, second] = s.engine.current(s.room);
    first.modifierId = "hallucination";
    s.engine.submit(first, "Исходник");
    q.pump();
    await until(() => first.status === "success");
    expect(calls).toEqual([
      "text-first",
      "text-second",
      "image-first",
      "image-second",
    ]);
    expect(first.metadata).toMatchObject({
      textModel: "text-second",
      imageModel: "image-second",
    });
    rejected = true;
    s.engine.submit(second, "Заблокированный промпт");
    q.pump();
    await until(() => second.status === "rejected");
    expect(calls.slice(4)).toEqual(["image-first"]);
    expect(second.effectivePrompt).toBeUndefined();
    expect(q.manualTasks()).toEqual([]);
  } finally {
    q.stop();
    vi.unstubAllGlobals();
    s.close();
  }
});

it("Админ получает ручной промпт после исчерпания списка и загружает изображение один раз", async () => {
  const c = { ...config(), demo: false };
  const { app, engine, queue } = await createApp(c);
  const bytes = await new MockImage().generate(
    "test",
    new AbortController().signal,
  );
  vi.stubGlobal("fetch", async () =>
    Response.json({ error: {} }, { status: 503 }),
  );
  try {
    const login = await app.inject({
      method: "POST",
      url: "/api/admin/login",
      payload: { code: process.env.ADMIN_CODE || "NeuroParty" },
    });
    expect(login.statusCode).toBe(200);
    const cookie = String(login.headers["set-cookie"]).split(";")[0];
    const revision = await app.inject({
      url: "/api/admin/generation",
      headers: { cookie },
    });
    const settings = await app.inject({
      method: "POST",
      url: "/api/admin/generation",
      headers: { cookie },
      payload: {
        revision: revision.json().revision,
        mode: "fallback",
        text: [],
        image: [profile("broken")],
      },
    });
    expect(settings.statusCode).toBe(200);
    const { room, player } = engine.create("Ведущий", 0, "Ручной тест");
    engine.join(room, "Игрок 2", 1);
    engine.join(room, "Игрок 3", 2);
    engine.command(room, player, "start", {
      commandId: "start",
      expectedVersion: room.version,
    });
    const turns = engine.current(room);
    for (const [index, turn] of turns.entries())
      engine.submit(turn, `Промпт ${index}`);
    engine.advance(room);
    queue.pump();
    await until(() => queue.manualTasks().length === 3);
    expect(room.phase).toBe("GENERATING");
    expect(room.match!.generationDeadlineAt! - engine.now()).toBeGreaterThan(
      290_000,
    );
    const foreign = turns.find((turn) => turn.playerId !== player.id)!;
    expect(JSON.stringify(engine.view(room, player))).not.toContain(
      foreign.effectivePrompt,
    );
    const [first, second, third] = turns;
    const url = (id: string, action: string) =>
      `/api/admin/generation/${room.code}/${id}/${action}`;
    const upload = (payload: Buffer, auth?: string) =>
      app.inject({
        method: "POST",
        url: url(first.id, "upload"),
        headers: {
          ...(auth ? { cookie: auth } : {}),
          "content-type": "application/octet-stream",
        },
        payload,
      });
    expect((await app.inject({ url: "/api/admin/dashboard" })).statusCode).toBe(
      403,
    );
    const dashboard = await app.inject({
      url: "/api/admin/dashboard",
      headers: { cookie },
    });
    expect(dashboard.json().manualTasks[0].prompt).toBe("Промпт 0");
    expect((await upload(bytes)).statusCode).toBe(403);
    expect((await upload(Buffer.from("invalid"), cookie)).statusCode).toBe(400);
    expect((await upload(bytes, cookie)).statusCode).toBe(200);
    expect(first.metadata?.imageProvider).toBe("manual");
    expect(first.outputImageId).toBeDefined();
    expect((await upload(bytes, cookie)).statusCode).toBe(409);
    for (const turn of [second, third]) {
      expect(
        (
          await app.inject({
            method: "POST",
            url: url(turn.id, "skip"),
            headers: { cookie },
            payload: {},
          })
        ).statusCode,
      ).toBe(200);
    }
    expect(room.match!.round).toBe(2);
    const nextInChain = engine
      .current(room)
      .find((turn) => turn.chain === first.chain);
    expect(nextInChain?.inputImageId).toBe(first.outputImageId);
    expect(queue.manualTasks()).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
    await app.close();
    rmSync(c.dataDir, { recursive: true, force: true });
  }
});
