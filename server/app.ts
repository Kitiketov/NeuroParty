import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import { Server } from "socket.io";
import { z } from "zod";
import { existsSync, createReadStream } from "node:fs";
import { resolve, join } from "node:path";
import { Engine, GameError, hash } from "./engine.js";
import { Store } from "./store.js";
import { JobQueue } from "./queue.js";
import { providers } from "./ai.js";
import { encodeChainGif } from "./chain-gif.js";
import type { Config } from "./config.js";
import { timers } from "../shared/types.js";
const identity = z.object({
  nickname: z.string().trim().min(1).max(24),
  avatarId: z.number().int().min(0).max(7).default(0),
});
const command = z
  .object({
    type: z.enum([
      "settings",
      "start",
      "submit",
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
    prompt: z.string().max(600).optional(),
    writeSeconds: z.number().optional(),
    modifierMode: z.string().optional(),
    gameMode: z.enum(["chaos", "classic"]).optional(),
    chaosMax: z.number().int().min(25).max(100).multipleOf(5).optional(),
  })
  .strict();
export async function createApp(config: Config) {
  const app = Fastify({ bodyLimit: 4096, logger: false });
  await app.register(cookie);
  await app.register(rateLimit, { max: 1000, timeWindow: "1 minute" });
  const store = new Store(config.dataDir),
    engine = new Engine(store, config),
    queue = new JobQueue(engine, providers(config));
  const allowed = (origin: string | undefined) =>
    !origin ||
    origin === config.origin ||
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
  app.get("/api/config", async () => ({
    demo: config.demo,
    requiresInvite: !!config.createSecret,
  }));
  app.post(
    "/api/rooms",
    { config: { rateLimit: { max: 8, timeWindow: "1 minute" } } },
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
              gameMode: z.enum(["chaos", "classic"]),
              chaosMax: z.number().int().min(25).max(100).multipleOf(5),
            })
            .strict()
            .optional(),
        })
        .parse(req.body);
      if (config.createSecret && hash(b.invite) !== hash(config.createSecret))
        throw new GameError("Неверный секрет создания комнаты", 403);
      const result = engine.create(b.nickname, b.avatarId, b.name, b.settings);
      setSession(reply, result.room.code, result.token);
      return engine.view(result.room, result.player);
    },
  );
  app.post(
    "/api/rooms/:code/join",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const b = identity.parse(req.body),
        r = engine.get((req.params as any).code);
      const result = engine.join(
        r,
        b.nickname,
        b.avatarId,
        req.cookies[cookieName(r.code)],
      );
      setSession(reply, r.code, result.token);
      return engine.view(r, result.player);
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
      if (engine.rooms.has(r.code)) engine.connected(r, p, -1);
    });
  });
  engine.onChange = (r) => {
    for (const socket of io.sockets.sockets.values())
      if (socket.data.code === r.code) {
        const p = r.players.find(
          (p) => p.id === socket.data.playerId && !p.left,
        );
        if (p) socket.emit("state:update", engine.view(r, p));
        else socket.disconnect(true);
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
