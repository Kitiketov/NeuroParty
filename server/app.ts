import sharp from "sharp";
import { randomBytes, randomUUID } from "node:crypto";
import { parsePhrase, displayPhrase, normalizeAnswer } from "./phrases.js";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import type { Room } from "./model.js";
import { Server } from "socket.io";
import { z } from "zod";
import { existsSync, createReadStream } from "node:fs";
import { resolve, join } from "node:path";
import { Engine, GameError, hash } from "./engine.js";
import { Store } from "./store.js";
import { JobQueue } from "./queue.js";
import { GenerationSettings } from "./generation-settings.js";
import { providers } from "./ai.js";
import { encodeChainGif } from "./chain-gif.js";
import type { Config } from "./config.js";
import { timers, themes } from "../shared/types.js";
const avatarInput = z
  .string()
  .max(100000)
  .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/);
async function normalizeAvatar(data?: string) {
  if (!data) return undefined;
  try {
    const input = sharp(Buffer.from(data.split(",")[1], "base64"), {
      limitInputPixels: 256 * 256,
    });
    const meta = await input.metadata();
    if (
      meta.format !== "png" ||
      meta.width !== meta.height ||
      (meta.pages ?? 1) !== 1
    )
      throw new Error();
    const png = await input
      .resize(32, 32, { kernel: "lanczos3" })
      .png()
      .toBuffer();
    return "data:image/png;base64," + png.toString("base64");
  } catch {
    throw new GameError("Не удалось прочитать изображение аватара");
  }
}
const identity = z.object({
  avatarImage: avatarInput.optional(),
  nickname: z.string().trim().min(1).max(24),
  avatarId: z.number().int().min(0).max(7).default(0),
});
const command = z
  .object({
    type: z.enum([
      "addBot",
      "settings",
      "start",
      "submit",
      "guess",
      "gradeGuess",
      "finishPhrasePrep",
      "next",
      "nextChain",
      "return",
      "abort",
      "leave",
    ]),
    commandId: z.string().uuid(),
    expectedVersion: z.number().int().optional(),
    matchId: z.string().uuid().optional(),
    roundId: z.string().uuid().optional(),
    prompt: z.string().optional(),
    guessId: z.string().uuid().optional(),
    feedback: z.enum(["hot", "cold", "exact"]).optional(),
    writeSeconds: z.number().optional(),
    modifierMode: z.string().optional(),
    gameMode: z.enum(["chaos", "classic", "phrases"]).optional(),
    chaosMax: z.number().int().min(25).max(100).multipleOf(5).optional(),
  })
  .strict();
export async function createApp(config: Config) {
  const app = Fastify({ bodyLimit: 4096, logger: false });
  await app.register(cookie);
  await app.register(rateLimit, { max: 1000, timeWindow: "1 minute" });
  const store = new Store(config.dataDir);
  const runtimeConfig = {
    ...config,
    demo: store.loadGenerationMode() ?? config.demo,
  };
  const engine = new Engine(store, runtimeConfig);
  const demoGeneration = new GenerationSettings(store, {
    ...config,
    demo: true,
    textProvider: "mock",
    imageProvider: "mock",
  });
  const liveGeneration = new GenerationSettings(store, {
    ...config,
    demo: false,
    textProvider: config.demo ? "groq" : config.textProvider,
    imageProvider: config.demo ? "tokvian" : config.imageProvider,
    textKey: config.demo ? "" : config.textKey,
    imageKey: config.demo ? "" : config.imageKey,
  });
  const settingsForRoom = (room: Room) =>
    engine.demoFor(room) ? demoGeneration : liveGeneration;
  const queue = new JobQueue(engine, providers(config), settingsForRoom);
  engine.canUseManual = (room) => settingsForRoom(room).canUseManual();
  const allowed = (origin: string | undefined) =>
    !origin ||
    origin === config.origin ||
    origin === "http://localhost:" + config.port ||
    (process.env.NODE_ENV !== "production" &&
      origin === "http://localhost:5173");
  app.addHook("onRequest", async (req, reply) => {
    reply
      .header("X-Content-Type-Options", "nosniff")
      .header("Referrer-Policy", "same-origin")
      .header("X-Frame-Options", "DENY");
    if (req.url.startsWith("/api")) {
      reply.header("Cache-Control", "private, no-store");
      if (!allowed(req.headers.origin))
        return reply.code(403).send({ error: "Недопустимый источник запроса" });
    }
  });
  app.addHook("onSend", async (_req, reply, payload) => {
    if (process.env.NODE_ENV === "production")
      reply.header(
        "Content-Security-Policy",
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
      );
    return payload;
  });
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof GameError)
      return reply.code(err.status).send({ error: err.message });
    if (err instanceof z.ZodError)
      return reply.code(400).send({ error: "Проверьте введённые данные" });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500)
      return reply.code(status).send({
        error:
          status === 429
            ? "Слишком много запросов. Подождите немного."
            : "Не удалось обработать запрос",
      });
    console.error(
      JSON.stringify({ event: "server_error", name: (err as Error).name }),
    );
    return reply
      .code(500)
      .send({ error: "Ошибка сервера. Попробуйте ещё раз." });
  });
  const avatarProfiles = new Map<string, string>();
  function rememberAvatar(
    cookie: string | undefined,
    image: string | undefined,
    reply: import("fastify").FastifyReply,
  ) {
    if (!image) {
      if (cookie) avatarProfiles.delete(cookie);
      reply.clearCookie("ng_photo", { path: "/" });
      return;
    }
    const key = cookie && avatarProfiles.has(cookie) ? cookie : randomUUID();
    avatarProfiles.set(key, image);
    reply.setCookie("ng_photo", key, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: config.cookieSecure,
      maxAge: 365 * 86400,
    });
  }
  app.post(
    "/api/avatar-profile",
    {
      bodyLimit: 105000,
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      const data = z
        .object({ avatarImage: avatarInput.nullable() })
        .parse(req.body);
      const image = await normalizeAvatar(data.avatarImage ?? undefined);
      rememberAvatar(req.cookies.ng_photo, image, reply);
      return { avatarImage: image };
    },
  );
  let adminToken = randomBytes(32).toString("hex");
  app.post(
    "/api/admin/login",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(
        new URL(config.origin).hostname,
      );
      if ((!local || config.cookieSecure) && !process.env.ADMIN_CODE)
        throw new GameError("Задайте ADMIN_CODE в окружении сервера", 403);
      if (
        z.object({ code: z.string() }).parse(req.body).code !==
        (process.env.ADMIN_CODE || "NeuroParty")
      )
        throw new GameError("Неверный код администратора", 403);
      reply.setCookie("ng_admin", adminToken, {
        path: "/api/admin",
        httpOnly: true,
        sameSite: "strict",
        secure: config.cookieSecure,
      });
      return { ok: true };
    },
  );
  app.addHook("onRequest", async (req) => {
    if (
      req.url.startsWith("/api/admin/") &&
      req.url.split("?")[0] !== "/api/admin/login" &&
      req.cookies.ng_admin !== adminToken
    )
      throw new GameError("Введите код администратора", 403);
  });
  app.addContentTypeParser(
    "application/octet-stream",
    { parseAs: "buffer" },
    (_req, body, done) => done(null, body),
  );
  const adminRooms = () =>
    [...engine.rooms.values()].map((r) => ({
      code: r.code,
      name: r.name,
      phase: r.phase,
      demo: engine.demoFor(r),
      settings: r.settings,
      phrases: r.phrasePool,
      theme: r.theme || "original",
      pausedAt: r.pausedAt,
      serverNow: engine.now(),
      round: r.match?.round,
      roundId: r.match?.roundId,
      matchId: r.match?.id,
      deadlineAt:
        r.phase === "GENERATING"
          ? r.match?.generationDeadlineAt
          : r.phase === "WRITING"
            ? r.match?.deadlineAt
            : undefined,
      players: r.players
        .filter((p) => !p.left)
        .map((p) => ({
          id: p.id,
          name: p.nickname,
          avatarImage: p.avatarImage,
          bot: p.bot,
          connected: engine.isConnected(p),
          host: p.id === r.hostId,
        })),
    }));
  app.get("/api/admin/rooms", async () => adminRooms());
  app.get("/api/admin/dashboard", async () => ({
    rooms: adminRooms(),
    phrases: engine.globalPhrases,
    demo: runtimeConfig.demo,
    manualTasks: queue.manualTasks(),
  }));
  const generationProfile = z.object({
    profile: z.enum(["demo", "live"]).optional(),
  });
  const generationFor = (query: unknown) => {
    const { profile } = generationProfile.parse(query);
    return (profile ? profile === "demo" : runtimeConfig.demo)
      ? demoGeneration
      : liveGeneration;
  };
  app.get("/api/admin/generation", async (req) =>
    generationFor(req.query).view(),
  );
  app.post("/api/admin/generation", { bodyLimit: 80 * 1024 }, async (req) => {
    const profile = generationFor(req.query);
    const settings = profile.update(req.body);
    queue.pump();
    return settings;
  });
  app.post(
    "/api/admin/generation/check-glasna",
    {
      bodyLimit: 16 * 1024,
      config: { rateLimit: { max: 12, timeWindow: "1 minute" } },
    },
    async (req) => generationFor(req.query).checkGlasna(req.body),
  );
  app.post("/api/admin/generation/mode", async (req) => {
    const { demo } = z.object({ demo: z.boolean() }).parse(req.body);
    if (demo === runtimeConfig.demo) return { demo };
    const { mode, image } = liveGeneration.current;
    if (
      !demo &&
      mode !== "manual" &&
      !image.some((provider) => provider.model && provider.apiKey)
    )
      throw new GameError(
        "Сохраните модель изображений и API-ключ в профиле реальных провайдеров",
      );
    store.saveGenerationMode(demo);
    runtimeConfig.demo = demo;
    for (const room of engine.rooms.values())
      if (room.phase === "LOBBY") engine.save(room);
    return { demo };
  });
  const manualParams = z.object({ code: z.string().max(12), id: z.uuid() });
  app.post(
    "/api/admin/generation/:code/:id/upload",
    {
      bodyLimit: 10 * 1024 * 1024,
      config: { rateLimit: { max: 48, timeWindow: "1 minute" } },
    },
    async (req) => {
      const { code, id } = manualParams.parse(req.params);
      if (!Buffer.isBuffer(req.body))
        throw new GameError("Выберите файл изображения");
      await queue.uploadManual(code, id, req.body);
      queue.pump();
      return { ok: true };
    },
  );
  app.post("/api/admin/generation/:code/:id/skip", async (req) => {
    const { code, id } = manualParams.parse(req.params);
    queue.skipManual(code, id);
    queue.pump();
    return { ok: true };
  });
  app.post("/api/admin/reset", async () => {
    avatarProfiles.clear();
    engine.resetServer();
    queue.pump();
    adminToken = randomBytes(32).toString("hex");
    return { ok: true };
  });
  app.post("/api/admin/:code/add-bot", async (req) => {
    const room = engine.get((req.params as { code: string }).code);
    engine.addBot(room);
    engine.save(room);
    return { ok: true };
  });
  const botSeat = (params: unknown) => {
    const { code, id } = z
      .object({ code: z.string(), id: z.string().uuid() })
      .parse(params);
    const room = engine.get(code),
      bot = room.players.find((p) => p.id === id && p.bot && !p.left);
    if (!engine.demoFor(room) || !bot)
      throw new GameError("Бот недоступен", 404);
    return { room, bot };
  };
  app.post(
    "/api/admin/:code/bots/:id/profile",
    { bodyLimit: 105000 },
    async (req) => {
      botSeat(req.params);
      const patch = z
        .object({
          nickname: identity.shape.nickname.optional(),
          avatarImage: avatarInput.optional(),
        })
        .strict()
        .refine((b) => b.nickname !== undefined || b.avatarImage !== undefined)
        .parse(req.body);
      const image = await normalizeAvatar(patch.avatarImage);
      const { room, bot } = botSeat(req.params);
      if (patch.nickname !== undefined) bot.nickname = patch.nickname;
      if (image !== undefined) bot.avatarImage = image;
      engine.save(room);
      return { ok: true };
    },
  );
  app.post("/api/admin/:code/bots/:id/view", async (req) => {
    const { room, bot } = botSeat(req.params);
    engine.botControlUntil.set(bot.id, engine.now() + 5000);
    return engine.view(room, bot);
  });
  app.post("/api/admin/:code/bots/:id/play", async (req) => {
    const { room, bot } = botSeat(req.params);
    const b = command.parse(req.body);
    if (!["submit", "guess", "gradeGuess", "finishPhrasePrep"].includes(b.type))
      throw new GameError("Доступны только игровые ходы", 403);
    engine.command(room, bot, b.type, b);
    queue.pump();
    return engine.view(room, bot);
  });
  app.get("/api/admin/:code/bots/:id/image/:image", async (req, reply) => {
    const { room, bot } = botSeat(req.params);
    const { image } = z.object({ image: z.string().uuid() }).parse(req.params);
    if (
      !engine.canSeeImage(room, bot, image) ||
      store.image(image)?.room_id !== room.id
    )
      throw new GameError("Изображение недоступно", 404);
    return reply
      .type("image/png")
      .send(createReadStream(join(config.dataDir, "images", image + ".png")));
  });
  app.post("/api/admin/:code/action", async (req) => {
    const room = engine.get((req.params as { code: string }).code);
    const b = z
      .discriminatedUnion("action", [
        z.object({ action: z.literal("kick"), id: z.string().uuid() }),
        z.object({ action: z.literal("theme"), theme: z.enum(themes) }),
        z.object({
          action: z.enum(["stop", "pause", "resume", "time"]),
          roundId: z.string().uuid(),
          seconds: z.number().int().min(1).max(600).optional(),
        }),
      ])
      .parse(req.body);
    const m = room.match;
    if (b.action === "theme") room.theme = b.theme;
    else if (b.action === "kick") {
      const p = room.players.find((p) => p.id === b.id && !p.left);
      if (!p) throw new GameError("Игрок уже покинул комнату", 409);
      engine.command(room, p, "leave", { commandId: randomUUID() });
    } else {
      if (!m || m.roundId !== b.roundId)
        throw new GameError("Раунд изменился", 409);
      if (b.action === "stop") {
        room.match = undefined;
        room.pausedAt = undefined;
        room.phase = "LOBBY";
        room.players = room.players.filter((p) => !p.left);
      } else if (
        b.action === "pause" &&
        room.pausedAt === undefined &&
        ["WRITING", "GENERATING", "REVEAL"].includes(room.phase)
      )
        room.pausedAt = engine.now();
      else if (b.action === "resume" && room.pausedAt !== undefined) {
        const elapsed = engine.now() - room.pausedAt;
        m.deadlineAt += elapsed;
        if (m.generationDeadlineAt) m.generationDeadlineAt += elapsed;
        room.pausedAt = undefined;
        engine.advance(room);
      } else if (
        b.action === "time" &&
        b.seconds &&
        ["WRITING", "GENERATING"].includes(room.phase)
      ) {
        if (room.phase === "WRITING") m.deadlineAt += b.seconds * 1000;
        else
          m.generationDeadlineAt =
            (m.generationDeadlineAt || engine.now()) + b.seconds * 1000;
      } else throw new GameError("Действие недоступно на этом этапе", 409);
    }
    engine.save(room);
    queue.pump();
    return { ok: true };
  });
  app.post("/api/admin/:code/remove-phrase", async (req) => {
    const code = (req.params as { code: string }).code;
    const phrase = z.object({ phrase: z.string() }).parse(req.body).phrase;
    const pools =
      code === "global"
        ? [
            engine.globalPhrases,
            ...[...engine.rooms.values()].map((r) => r.phrasePool!),
          ]
        : [engine.get(code).phrasePool!];
    if (pools.some((pool) => pool.includes(phrase) && pool.length <= 8))
      throw new GameError("Должно остаться минимум восемь фраз");
    for (const pool of pools) {
      const i = pool.indexOf(phrase);
      if (i >= 0) pool.splice(i, 1);
    }
    for (const r of engine.rooms.values())
      if (pools.includes(r.phrasePool!)) engine.save(r);
    return { ok: true };
  });
  app.post("/api/admin/:code/phrase", async (req) => {
    const code = (req.params as { code: string }).code;
    const pool =
      code === "global" ? engine.globalPhrases : engine.get(code).phrasePool!;
    const phrase = z
      .object({ phrase: z.string().trim().min(1).max(240) })
      .parse(req.body).phrase;
    try {
      parsePhrase(phrase);
    } catch (e) {
      throw new GameError((e as Error).message);
    }
    const key = (value: string) => normalizeAnswer(displayPhrase(value));
    if (pool.some((s) => key(s) === key(phrase)))
      throw new GameError("Такая фраза уже есть");
    pool.push(phrase);
    for (const r of engine.rooms.values()) {
      if (
        code === "global" &&
        !r.phrasePool!.some((s) => key(s) === key(phrase))
      )
        r.phrasePool!.push(phrase);
      if (code === "global" || code === r.code) engine.save(r);
    }
    return adminRooms();
  });
  app.post("/api/admin/:code/settings", async (req) => {
    const room = engine.get((req.params as { code: string }).code);
    if (room.phase !== "LOBBY")
      throw new GameError("Настройки доступны в лобби", 409);
    const b = command.parse({
      ...z.object({}).passthrough().parse(req.body),
      type: "settings",
      commandId: randomUUID(),
    });
    engine.command(
      room,
      room.players.find((p) => p.id === room.hostId)!,
      "settings",
      b,
    );
    return adminRooms();
  });
  const cookieName = (code: string) => `ng_${code}`;
  const auth = (req: any) => {
    const r = engine.get(req.params.code);
    return { r, p: engine.authenticate(r, req.cookies[cookieName(r.code)]) };
  };
  const setSession = (reply: any, code: string, token: string) =>
    reply.setCookie(cookieName(code), token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: config.cookieSecure,
      maxAge: 48 * 3600,
    });
  app.get("/health", async () => {
    store.health();
    return { ok: true };
  });
  app.get("/api/config", async (req) => ({
    avatarImage: avatarProfiles.get(req.cookies.ng_photo || ""),
    demo: runtimeConfig.demo,
    requiresInvite: !!config.createSecret,
  }));
  app.post(
    "/api/rooms",
    {
      bodyLimit: 105000,
      config: { rateLimit: { max: 8, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      const b = identity
        .extend({
          name: z.string().trim().max(60).default(""),
          invite: z.string().max(256).default(""),
          settings: z
            .object({
              writeSeconds: z.union(
                timers.map((seconds) => z.literal(seconds)),
              ),
              modifierMode: z.enum(["individual", "shared"]),
              gameMode: z.enum(["chaos", "classic", "phrases"]),
              chaosMax: z.number().int().min(25).max(100).multipleOf(5),
            })
            .strict()
            .optional(),
        })
        .parse(req.body);
      if (config.createSecret && hash(b.invite) !== hash(config.createSecret))
        throw new GameError("Неверный секрет создания комнаты", 403);
      const result = engine.create(
        b.nickname,
        b.avatarId,
        b.name,
        b.settings,
        b.avatarImage
          ? await normalizeAvatar(b.avatarImage)
          : avatarProfiles.get(req.cookies.ng_photo || ""),
      );
      setSession(reply, result.room.code, result.token);
      return engine.view(result.room, result.player);
    },
  );
  app.post(
    "/api/rooms/:code/join",
    {
      bodyLimit: 105000,
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      const b = identity.parse(req.body),
        avatarImage = b.avatarImage
          ? await normalizeAvatar(b.avatarImage)
          : avatarProfiles.get(req.cookies.ng_photo || ""),
        r = engine.get((req.params as any).code);
      const result = engine.join(
        r,
        b.nickname,
        b.avatarId,
        req.cookies[cookieName(r.code)],
        avatarImage,
      );
      setSession(reply, r.code, result.token);
      return engine.view(r, result.player);
    },
  );
  app.post(
    "/api/rooms/:code/avatar",
    { bodyLimit: 105000 },
    async (req, reply) => {
      auth(req);
      const image = await normalizeAvatar(
        z.object({ avatarImage: avatarInput }).parse(req.body).avatarImage,
      );
      const { r, p } = auth(req);
      rememberAvatar(req.cookies.ng_photo, image, reply);
      p.avatarImage = image;
      engine.save(r);
      return engine.view(r, p);
    },
  );
  app.get("/api/rooms/:code/state", async (req) => {
    const { r, p } = auth(req);
    return engine.view(r, p);
  });
  app.post(
    "/api/rooms/:code/commands",
    { config: { rateLimit: { max: 300, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const { r, p } = auth(req),
        b = command.parse(req.body);
      engine.command(r, p, b.type, b);
      queue.pump();
      if (b.type === "leave") {
        reply.clearCookie(cookieName(r.code), { path: "/" });
        return { left: true };
      }
      return engine.view(r, p);
    },
  );
  app.get(
    "/api/rooms/:code/matches/:matchId/chains/:chain/gif",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const { r, p } = auth(req);
      const { matchId, chain: index } = z
        .object({
          matchId: z.string().uuid(),
          chain: z.coerce.number().int().min(0).max(7),
        })
        .parse(req.params);
      const view = engine.view(r, p);
      const chain = view.reveal?.chains.find((item) => item.index === index);
      if (
        view.matchId !== matchId ||
        !chain ||
        chain.turns.length !== view.roundCount
      )
        throw new GameError("Цепочка ещё не раскрыта целиком", 404);
      const paths = chain.turns.flatMap(({ imageId }) =>
        imageId ? [join(config.dataDir, "images", `${imageId}.png`)] : [],
      );
      if (paths.length === 0)
        throw new GameError("В цепочке нет картинок", 404);
      const gif = await encodeChainGif(paths);
      return reply
        .type("image/gif")
        .header(
          "Content-Disposition",
          `attachment; filename="neurogartik-${r.code}-chain-${index + 1}.gif"`,
        )
        .send(gif);
    },
  );
  app.get("/api/images/:id", async (req, reply) => {
    const id = z
        .string()
        .uuid()
        .parse((req.params as any).id),
      row = store.image(id);
    if (!row) throw new GameError("Изображение не найдено", 404);
    const r = [...engine.rooms.values()].find((r) => r.id === row.room_id);
    if (!r) throw new GameError("Изображение не найдено", 404);
    const p = engine.authenticate(r, req.cookies[cookieName(r.code)]);
    if (!engine.canSeeImage(r, p, id))
      throw new GameError("Изображение ещё не раскрыто", 403);
    const path = join(config.dataDir, "images", `${id}.png`);
    if (!existsSync(path))
      throw new GameError("Изображение больше не доступно", 404);
    return reply.type("image/png").send(createReadStream(path));
  });
  const io = new Server(app.server, {
    maxHttpBufferSize: 4096,
    serveClient: false,
    allowRequest: (req, done) => done(null, allowed(req.headers.origin)),
    cors: {
      origin: [
        config.origin,
        "http://localhost:" + config.port,
        ...(process.env.NODE_ENV !== "production"
          ? ["http://localhost:5173"]
          : []),
      ],
      credentials: true,
    },
  });
  io.use((socket, next) => {
    try {
      const code = z
        .string()
        .regex(/^[A-F0-9]{6}$/)
        .parse(socket.handshake.auth.code);
      const r = engine.get(code);
      const cookies = app.parseCookie(socket.request.headers.cookie || "");
      const p = engine.authenticate(r, cookies[cookieName(code)]);
      socket.data = { code, playerId: p.id };
      next();
    } catch {
      next(new Error("Сессия недействительна"));
    }
  });
  io.on("connection", (socket) => {
    const r = engine.get(socket.data.code),
      p = r.players.find((p) => p.id === socket.data.playerId)!;
    engine.connected(r, p, 1);
    socket.emit("state:update", engine.view(r, p));
    socket.on("disconnect", () => {
      if (engine.rooms.has(r.code) && !p.left) engine.connected(r, p, -1);
    });
  });
  engine.onChange = (r) => {
    for (const socket of io.sockets.sockets.values())
      if (socket.data.code === r.code) {
        const p = r.players.find(
          (p) => p.id === socket.data.playerId && !p.left,
        );
        if (!engine.rooms.has(r.code) || !p) {
          socket.emit(
            "room:removed",
            p ? "Комната удалена" : "Вы покинули комнату",
          );
          socket.disconnect(true);
        } else socket.emit("state:update", engine.view(r, p));
      }
  };
  const publicDir = resolve("dist/public");
  if (existsSync(publicDir)) {
    await app.register(fastifyStatic, { root: publicDir });
    app.setNotFoundHandler((req, reply) =>
      req.url.startsWith("/api")
        ? reply.code(404).send({ error: "Не найдено" })
        : reply.sendFile("index.html"),
    );
  }
  const timer = setInterval(() => {
      engine.tick();
      queue.pump();
    }, 250),
    cleanup = setInterval(() => engine.cleanup(), 3600000);
  timer.unref();
  cleanup.unref();
  engine.tick();
  queue.pump();
  app.addHook("preClose", async () => {
    clearInterval(timer);
    clearInterval(cleanup);
    queue.stop();
    // Close upgraded sockets before Fastify waits for the HTTP server to drain.
    for (const socket of io.sockets.sockets.values()) socket.conn.close();
  });
  app.addHook("onClose", async () => {
    await new Promise<void>((done) => io.close(() => done()));
    store.close();
  });
  return { app, engine, queue, io };
}
