import { randomBytes, randomUUID, createHash } from "node:crypto";
import type { State, Settings } from "../shared/types.js";
import { timers } from "../shared/types.js";
import {
  assignment,
  chooseModifier,
  chaosLabel,
  modifier,
  roundChaos,
  shuffled,
} from "./chaos.js";
import { terminal, type Room, type Player, type Turn } from "./model.js";
import type { Config } from "./config.js";
import { Store } from "./store.js";
export class GameError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const seeds = [
  "Кот-космонавт поливает цветы на Луне",
  "Лягушка продаёт облака на рынке",
  "Чайник путешествует на воздушном шаре",
  "Пингвин дирижирует оркестром грибов",
];
export class Engine {
  rooms = new Map<string, Room>();
  connections = new Map<string, number>();
  onChange: (room: Room) => void = () => {};
  constructor(
    public store: Store,
    public config: Config,
    public now = () => Date.now(),
    public rng = Math.random,
  ) {
    for (const r of store.load()) {
      this.rooms.set(r.code, r);
      for (const p of r.players) p.disconnectedAt = this.now();
      for (const t of r.match?.turns || [])
        if (t.running && t.status === "pending") {
          t.running = false;
          if (t.stage === "text") {
            t.effectivePrompt = t.originalPrompt;
            t.modifierOutcome = "not_applied";
            t.stage = "image";
            t.attempts = 0;
            t.reason = "rewrite_interrupted";
          } else this.fallback(t, "interrupted");
        }
      this.save(r);
    }
  }
  save(r: Room) {
    r.version++;
    this.store.save(r);
    this.onChange(r);
  }
  get(code: string) {
    const r = this.rooms.get(code.toUpperCase());
    if (!r) throw new GameError("Комната не найдена", 404);
    return r;
  }
  authenticate(r: Room, token?: string) {
    const p = token
      ? r.players.find((p) => !p.left && p.tokenHash === hash(token))
      : undefined;
    if (!p) throw new GameError("Войдите в комнату", 401);
    return p;
  }
  newPlayer(nickname: string, avatarId: number) {
    const token = randomBytes(32).toString("hex");
    return {
      token,
      player: {
        id: randomUUID(),
        nickname,
        avatarId,
        tokenHash: hash(token),
        disconnectedAt: this.now(),
      } satisfies Player,
    };
  }
  create(
    nickname: string,
    avatarId: number,
    name: string,
    settings?: Settings,
  ) {
    const { token, player } = this.newPlayer(nickname, avatarId);
    let code = "";
    do {
      code = randomBytes(4).toString("hex").slice(0, 6).toUpperCase();
    } while (this.rooms.has(code));
    const r: Room = {
      id: randomUUID(),
      code,
      name: name || "Комната нейрохаоса",
      hostId: player.id,
      phase: "LOBBY",
      settings: { writeSeconds: 120, modifierMode: "individual", ...settings },
      players: [player],
      version: 0,
      createdAt: this.now(),
      lastActivityAt: this.now(),
      commands: [],
    };
    this.rooms.set(code, r);
    this.save(r);
    return { room: r, token, player };
  }
  join(r: Room, nickname: string, avatarId: number, existing?: string) {
    if (existing) {
      try {
        return {
          room: r,
          player: this.authenticate(r, existing),
          token: existing,
        };
      } catch {}
    }
    if (r.phase === "CLOSED")
      throw new GameError(
        "Эта комната уже закрыта. Попросите новую ссылку.",
        410,
      );
    if (r.phase !== "LOBBY")
      throw new GameError(
        "Игра уже началась. Дождитесь следующего матча.",
        409,
      );
    if (r.players.length >= 8)
      throw new GameError("В комнате уже восемь игроков", 409);
    const { token, player } = this.newPlayer(nickname, avatarId);
    r.players.push(player);
    r.lastActivityAt = this.now();
    this.save(r);
    return { room: r, token, player };
  }
  connected(r: Room, p: Player, delta: number) {
    const count = Math.max(0, (this.connections.get(p.id) || 0) + delta);
    if (count) this.connections.set(p.id, count);
    else this.connections.delete(p.id);
    if (!count) p.disconnectedAt = this.now();
    if (r.phase !== "CLOSED") r.lastActivityAt = this.now();
    this.save(r);
  }
  isConnected(p: Player) {
    return !p.left && (this.connections.get(p.id) || 0) > 0;
  }
  current(r: Room) {
    return r.match?.turns.filter((t) => t.round === r.match!.round) || [];
  }
  command(r: Room, p: Player, type: string, b: Record<string, unknown>) {
    if (p.left) throw new GameError("Вы вышли из комнаты", 401);
    const key = `${p.id}:${b.commandId}`;
    if (r.commands.includes(key)) return;
    const host = () => {
      if (r.hostId !== p.id)
        throw new GameError("Это действие доступно только ведущему", 403);
    };
    const phase = (...allowed: string[]) => {
      if (!allowed.includes(r.phase))
        throw new GameError("Действие недоступно на этом этапе", 409);
    };
    const version = () => {
      if (b.expectedVersion !== r.version)
        throw new GameError("Состояние изменилось. Повторите действие.", 409);
    };
    switch (type) {
      case "settings":
        host();
        phase("LOBBY");
        if (
          !timers.includes(b.writeSeconds as (typeof timers)[number]) ||
          !["individual", "shared"].includes(String(b.modifierMode)) ||
          (b.gameMode !== undefined &&
            b.gameMode !== "chaos" &&
            b.gameMode !== "classic") ||
          (b.chaosMax !== undefined &&
            (typeof b.chaosMax !== "number" ||
              b.chaosMax < 25 ||
              b.chaosMax > 100 ||
              b.chaosMax % 5 !== 0))
        )
          throw new GameError("Неверные настройки");
        r.settings = {
          ...r.settings,
          writeSeconds: Number(b.writeSeconds),
          modifierMode: b.modifierMode as Settings["modifierMode"],
          ...(b.gameMode !== undefined
            ? { gameMode: b.gameMode as Settings["gameMode"] }
            : {}),
          ...(b.chaosMax !== undefined
            ? { chaosMax: b.chaosMax as number }
            : {}),
        };
        break;
      case "start":
        host();
        phase("LOBBY");
        version();
        if (r.players.length < 3 || r.players.length > 8)
          throw new GameError("Для старта нужно от 3 до 8 игроков");
        r.match = {
          id: randomUUID(),
          order: shuffled(
            r.players.map((p) => p.id),
            this.rng,
          ),
          settings: { ...r.settings },
          round: 0,
          roundId: "",
          deadlineAt: 0,
          turns: [],
          revealChain: 0,
          revealStep: 0,
          startedAt: this.now(),
        };
        this.nextRound(r);
        break;
      case "submit": {
        phase("WRITING");
        const m = r.match!;
        if (b.matchId !== m.id || b.roundId !== m.roundId)
          throw new GameError("Этот раунд уже закончился", 409);
        if (this.now() >= m.deadlineAt) {
          this.tick();
          throw new GameError("Время вышло", 409);
        }
        const t = this.current(r).find((t) => t.playerId === p.id)!;
        if (t.status !== "waiting") break;
        const prompt = typeof b.prompt === "string" ? b.prompt.trim() : "";
        if (!prompt || [...prompt].length > 300)
          throw new GameError("Введите от 1 до 300 символов");
        this.submit(t, prompt);
        this.advance(r);
        break;
      }
      case "next":
        host();
        phase("REVEAL");
        version();
        if (r.match!.revealStep >= r.match!.order.length - 1)
          throw new GameError("Перейдите к следующей цепочке");
        r.match!.revealStep++;
        this.finishReveal(r);
        break;
      case "nextChain":
        host();
        phase("REVEAL");
        version();
        if (r.match!.revealStep !== r.match!.order.length - 1)
          throw new GameError("Сначала раскройте все ходы");
        if (r.match!.revealChain >= r.match!.order.length - 1)
          throw new GameError("Все цепочки уже открыты");
        r.match!.revealChain++;
        r.match!.revealStep = 0;
        break;
      case "return":
        host();
        phase("FINISHED");
        version();
        this.store.archive(r);
        r.match = undefined;
        r.phase = "LOBBY";
        r.players = r.players.filter((p) => !p.left);
        break;
      case "abort":
        host();
        phase("WRITING", "GENERATING", "REVEAL", "FINISHED", "LOBBY");
        this.closeRoom(r, "aborted");
        break;
      case "leave":
        p.left = true;
        p.tokenHash = "";
        this.connections.delete(p.id);
        if (r.phase === "LOBBY")
          r.players = r.players.filter((x) => x.id !== p.id);
        if (r.hostId === p.id) {
          const successor =
            r.players.find((x) => !x.left && this.isConnected(x)) ||
            r.players.find((x) => !x.left);
          if (successor) r.hostId = successor.id;
          else if (r.phase === "LOBBY") r.phase = "CLOSED";
        }
        break;
      default:
        throw new GameError("Неизвестная команда");
    }
    r.commands.push(key);
    if (r.commands.length > 512) r.commands.shift();
    r.lastActivityAt = this.now();
    this.save(r);
  }
  submit(t: Turn, prompt: string, auto = false) {
    t.originalPrompt = prompt;
    t.auto = auto;
    t.submittedAt = this.now();
    t.status = "pending";
    t.stage = t.modifierId ? "text" : "image";
    t.modifierOutcome = t.modifierId ? "pending" : "none";
    if (!t.modifierId) t.effectivePrompt = prompt;
  }
  nextRound(r: Room) {
    const m = r.match!;
    m.round++;
    m.roundId = randomUUID();
    m.deadlineAt = this.now() + m.settings.writeSeconds * 1000;
    m.generationDeadlineAt = undefined;
    r.phase = "WRITING";
    const level = roundChaos(m.settings, m.order.length, m.round);
    const common =
      m.settings.modifierMode === "shared"
        ? chooseModifier(level, m.sharedPrevious, this.rng)
        : undefined;
    for (let chain = 0; chain < m.order.length; chain++) {
      const prev = m.turns.find(
        (t) => t.chain === chain && t.round === m.round - 1,
      );
      const id =
        m.settings.modifierMode === "shared"
          ? common
          : chooseModifier(level, prev?.modifierId, this.rng);
      m.turns.push({
        id: randomUUID(),
        roundId: m.roundId,
        round: m.round,
        chain,
        playerId: assignment(m.order, chain, m.round),
        inputImageId: prev?.outputImageId,
        modifierId: id,
        modifierOutcome: id ? "pending" : "none",
        status: "waiting",
        stage: "done",
        attempts: 0,
        auto: false,
      });
    }
    m.sharedPrevious = common;
  }
  fallback(t: Turn, reason: string, rejected = false) {
    t.running = false;
    t.stage = "done";
    t.status = rejected ? "rejected" : "fallback";
    t.reason = reason;
    t.outputImageId = rejected ? undefined : t.inputImageId;
    if (rejected) {
      t.originalPrompt = undefined;
      t.effectivePrompt = undefined;
    }
    if (t.modifierOutcome === "pending") t.modifierOutcome = "not_applied";
  }
  advance(r: Room) {
    if (!["WRITING", "GENERATING"].includes(r.phase)) return;
    const m = r.match!,
      turns = this.current(r);
    if (r.phase === "WRITING" && turns.every((t) => t.status !== "waiting")) {
      r.phase = "GENERATING";
      m.generationDeadlineAt = this.now() + this.config.generationMs;
    }
    if (r.phase === "GENERATING" && turns.every(terminal)) {
      if (m.round === m.order.length) {
        r.phase = "REVEAL";
        m.revealChain = 0;
        m.revealStep = 0;
      } else this.nextRound(r);
    }
  }
  finishReveal(r: Room) {
    if (
      r.match!.revealChain === r.match!.order.length - 1 &&
      r.match!.revealStep === r.match!.order.length - 1
    )
      r.phase = "FINISHED";
  }
  tick() {
    const now = this.now();
    for (const r of this.rooms.values()) {
      if (r.phase === "CLOSED") continue;
      if (
        r.phase !== "FINISHED" &&
        now - r.lastActivityAt >= this.config.emptyRoomMs &&
        !r.players.some((p) => this.isConnected(p))
      ) {
        this.closeRoom(r, "room_empty");
        r.lastActivityAt = now;
        this.save(r);
        continue;
      }
      let changed = false;
      const host = r.players.find((p) => p.id === r.hostId);
      if (
        host &&
        !this.isConnected(host) &&
        this.now() - host.disconnectedAt > 30000
      ) {
        const order = r.match?.order || r.players.map((p) => p.id);
        const next = order
          .map((id) => r.players.find((p) => p.id === id)!)
          .find((p) => this.isConnected(p));
        if (next) {
          r.hostId = next.id;
          changed = true;
        }
      }
      if (r.phase === "WRITING" && this.now() >= r.match!.deadlineAt) {
        for (const t of this.current(r).filter((t) => t.status === "waiting")) {
          if (t.round === 1)
            this.submit(t, seeds[t.chain % seeds.length], true);
          else {
            t.status = "skipped";
            t.stage = "done";
            t.outputImageId = t.inputImageId;
            t.reason = "timeout";
            t.modifierOutcome = t.modifierId ? "not_applied" : "none";
          }
        }
        changed = true;
      }
      if (
        r.phase === "GENERATING" &&
        this.now() >= r.match!.generationDeadlineAt!
      ) {
        for (const t of this.current(r))
          if (!terminal(t)) this.fallback(t, "round_timeout");
        changed = true;
      }
      const before = `${r.phase}:${r.match?.round}`;
      this.advance(r);
      if (before !== `${r.phase}:${r.match?.round}`) changed = true;
      if (changed) this.save(r);
    }
  }
  private closeRoom(r: Room, reason: "aborted" | "room_empty") {
    for (const t of r.match?.turns || [])
      if (!terminal(t)) this.fallback(t, reason);
    r.phase = "CLOSED";
    r.closedReason = reason;
  }
  view(r: Room, p: Player): State {
    const m = r.match,
      turns = this.current(r);
    const v: State = {
      closedReason: r.closedReason,
      code: r.code,
      name: r.name,
      phase: r.phase,
      version: r.version,
      serverNow: this.now(),
      selfId: p.id,
      hostId: r.hostId,
      demo: this.config.demo,
      settings: m?.settings || r.settings,
      players: r.players.map((x) => ({
        id: x.id,
        nickname: x.nickname,
        avatarId: x.avatarId,
        connected: this.isConnected(x),
        submitted: !!turns.find(
          (t) => t.playerId === x.id && t.status !== "waiting",
        ),
      })),
      submittedCount: turns.filter((t) => t.status !== "waiting").length,
      resolvedCount: turns.filter(terminal).length,
    };
    if (m) {
      Object.assign(v, {
        matchId: m.id,
        roundId: m.roundId,
        roundNumber: m.round,
        roundCount: m.order.length,
        deadlineAt: m.deadlineAt,
        chaos: {
          level: roundChaos(m.settings, m.order.length, m.round),
          label: chaosLabel(roundChaos(m.settings, m.order.length, m.round)),
        },
      });
      if (["WRITING", "GENERATING"].includes(r.phase)) {
        const t = turns.find((t) => t.playerId === p.id)!;
        v.ownTask = {
          kind:
            m.round === 1
              ? "initial"
              : t.inputImageId
                ? "describe"
                : "recovery",
          inputImageId: t.inputImageId,
          modifier: modifier(t.modifierId),
          submitted: t.status !== "waiting",
          ownSubmittedPrompt: t.originalPrompt,
        };
      }
      if (["REVEAL", "FINISHED"].includes(r.phase)) {
        v.reveal = {
          chain: m.revealChain,
          step: m.revealStep,
          chains: Array.from({ length: m.revealChain + 1 }, (_, chain) => ({
            index: chain,
            turns: m.turns
              .filter(
                (t) =>
                  t.chain === chain &&
                  (chain < m.revealChain || t.round <= m.revealStep + 1),
              )
              .map((t) => {
                const author = r.players.find((p) => p.id === t.playerId)!;
                return {
                  id: t.id,
                  author: author.nickname,
                  avatarId: author.avatarId,
                  round: t.round,
                  originalPrompt:
                    t.status === "rejected" ? undefined : t.originalPrompt,
                  effectivePrompt:
                    t.status === "rejected" ? undefined : t.effectivePrompt,
                  modifier: modifier(t.modifierId),
                  modifierOutcome: t.modifierOutcome,
                  status: t.status,
                  reason: t.reason,
                  imageId: t.outputImageId,
                  auto: t.auto,
                };
              }),
          })),
        };
      }
    }
    return v;
  }
  canSeeImage(r: Room, p: Player, id: string) {
    const v = this.view(r, p);
    return (
      v.ownTask?.inputImageId === id ||
      !!v.reveal?.chains.some((c) => c.turns.some((t) => t.imageId === id))
    );
  }
  cleanup() {
    const cutoff = this.now() - this.config.retentionMs;
    for (const r of this.rooms.values())
      if (
        r.lastActivityAt < cutoff &&
        !r.players.some((p) => this.isConnected(p)) &&
        !r.match?.turns.some((t) => t.running)
      ) {
        this.store.remove(r);
        this.rooms.delete(r.code);
      }
    const keep = new Set<string>();
    for (const r of this.rooms.values())
      if (
        r.lastActivityAt >= cutoff ||
        r.players.some((p) => this.isConnected(p))
      )
        for (const t of r.match?.turns || [])
          for (const id of [t.inputImageId, t.outputImageId])
            if (id) keep.add(id);
    this.store.cleanupImages(cutoff, keep);
  }
}
