import {
  standardPhrases,
  displayPhrase,
  matchesPhrase,
  repeatsPhrase,
} from "./phrases.js";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import type { State, Settings } from "../shared/types.js";
import { imagePromptLimit, phraseImageLimit, timers } from "../shared/types.js";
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
  botControlUntil = new Map<string, number>();
  globalPhrases = [...standardPhrases];
  connections = new Map<string, number>();
  onChange: (room: Room) => void = () => {};
  canUseManual: (room: Room) => boolean = () => false;
  constructor(
    public store: Store,
    public config: Config,
    public now = () => Date.now(),
    public rng = Math.random,
  ) {
    for (const r of store.load()) {
      if (r.match) r.match.demo ??= config.demo;
      r.phrasePool = [...this.globalPhrases];
      this.rooms.set(r.code, r);
      for (const p of r.players) {
        p.disconnectedAt = this.now();
        delete p.avatarImage;
      }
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
  demoFor(r: Room) {
    return r.match?.demo ?? this.config.demo;
  }
  save(r: Room) {
    if (this.rooms.get(r.code) !== r) return;
    r.version++;
    this.store.save(r);
    this.onChange(r);
  }
  removeRoom(r: Room) {
    this.closeRoom(r, "room_empty");
    this.rooms.delete(r.code);
    for (const p of r.players) {
      this.connections.delete(p.id);
      this.botControlUntil.delete(p.id);
    }
    this.store.remove(r);
    this.onChange(r);
  }
  resetServer() {
    this.globalPhrases = [...standardPhrases];
    for (const r of this.rooms.values()) this.removeRoom(r);
    this.store.cleanupImages(Infinity, new Set());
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
  newPlayer(nickname: string, avatarId: number, avatarImage?: string) {
    const token = randomBytes(32).toString("hex");
    return {
      token,
      player: {
        id: randomUUID(),
        nickname,
        avatarId,
        avatarImage,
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
    avatarImage?: string,
  ) {
    const { token, player } = this.newPlayer(nickname, avatarId, avatarImage);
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
      phrasePool: [...this.globalPhrases],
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
  join(
    r: Room,
    nickname: string,
    avatarId: number,
    existing?: string,
    avatarImage?: string,
  ) {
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
    const { token, player } = this.newPlayer(nickname, avatarId, avatarImage);
    r.players.push(player);
    r.lastActivityAt = this.now();
    this.save(r);
    return { room: r, token, player };
  }
  addBot(r: Room) {
    if (!this.config.demo)
      throw new GameError("Боты доступны только в деморежиме", 403);
    if (r.phase !== "LOBBY" || r.players.length >= 8)
      throw new GameError(
        "Добавить бота можно в лобби со свободным местом",
        409,
      );
    const names = [
      "Картошка",
      "Морковка",
      "Кабачок",
      "Огурец",
      "Тыква",
      "Свёкла",
      "Редис",
      "Репа",
    ];
    const name = names
      .map((n) => "Бот " + n)
      .find((n) => !r.players.some((p) => p.nickname === n))!;
    const { player } = this.newPlayer(name, r.players.length);
    r.players.push({ ...player, bot: true });
  }
  playBots(r: Room) {
    const m = r.match;
    if (
      !this.demoFor(r) ||
      !m?.phraseRounds ||
      r.phase !== "WRITING" ||
      this.now() >= m.deadlineAt
    )
      return;
    const round = m.phraseRounds[m.round - 1];
    if (this.now() < (round.botReadyAt ?? 0)) return;
    const bots = r.players.filter(
      (p) =>
        p.bot && !p.left && (this.botControlUntil.get(p.id) || 0) <= this.now(),
    );
    const speaker = m.order[m.round - 1],
      turns = this.current(r);
    if (m.phraseStage === "prepare") {
      for (const bot of bots) {
        const turn = turns.findLast((t) => t.playerId === bot.id)!;
        const round = m.phraseRounds[turn.round - 1];
        if (this.phrasePrepDone(r, turn.round) || turn.status === "pending")
          continue;
        if (turn.status === "waiting" || turn.outputImageId)
          this.command(r, bot, "submit", {
            roundId: m.roundId,
            matchId: m.id,
            commandId: randomUUID(),
            prompt:
              displayPhrase(round.phrase) +
              (turn.outputImageId
                ? " крупным планом под дождём"
                : " на фоне ночного неба"),
          });
      }
      return;
    }
    const explain = bots.find((p) => p.id === speaker);
    const args = {
      roundId: m.roundId,
      matchId: m.id,
      commandId: randomUUID(),
      prompt: displayPhrase(round.phrase),
    };
    if (m.phraseStage === "guess" && explain) {
      const guess = round.guesses?.find((g) => g.feedback === undefined);
      if (guess)
        this.command(r, explain, "gradeGuess", {
          ...args,
          guessId: guess.id,
          feedback: matchesPhrase(round.phrase, guess.text) ? 100 : 0,
        });
      return;
    }
    if (explain && !turns.length) {
      this.command(r, explain, "submit", args);
      return;
    }
    const guessers = bots.filter((p) => p.id !== speaker);
    if (
      !round.botAttempted &&
      guessers.length &&
      turns.some(
        (t) =>
          t.outputImageId && this.now() - (t.submittedAt ?? this.now()) >= 4000,
      )
    ) {
      round.botAttempted = true;
      if (this.rng() < 0.1)
        this.command(
          r,
          guessers[Math.floor(this.rng() * guessers.length)],
          "guess",
          args,
        );
      else this.save(r);
    }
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
    const m = r.match;
    if (!m) return [];
    return m.phraseStage === "prepare"
      ? m.turns
      : m.turns.filter((t) => t.round === m.round);
  }
  command(r: Room, p: Player, type: string, b: Record<string, unknown>) {
    if (r.pausedAt !== undefined && !["leave", "abort"].includes(type))
      throw new GameError("Игра на паузе", 409);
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
      case "addBot":
        host();
        this.addBot(r);
        break;
      case "settings":
        host();
        phase("LOBBY");
        if (
          !timers.includes(b.writeSeconds as (typeof timers)[number]) ||
          !["individual", "shared"].includes(String(b.modifierMode)) ||
          (b.gameMode !== undefined &&
            b.gameMode !== "chaos" &&
            b.gameMode !== "classic" &&
            b.gameMode !== "phrases") ||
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
        if (
          !this.config.demo &&
          r.players.some((player) => player.bot && !player.left)
        )
          throw new GameError(
            "Перед реальной игрой исключите демо-ботов или создайте новую комнату",
          );
        r.match = {
          phraseRounds: r.settings.gameMode === "phrases" ? [] : undefined,
          id: randomUUID(),
          demo: this.config.demo,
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
        if (r.match.phraseRounds) this.preparePhrases(r);
        else this.nextRound(r);
        break;
      case "finishPhrasePrep":
      case "gradeGuess":
      case "guess":
      case "submit": {
        phase("WRITING");
        const m = r.match!;
        if (b.matchId !== m.id || b.roundId !== m.roundId)
          throw new GameError("Этот раунд уже закончился", 409);
        if (this.now() >= m.deadlineAt) {
          this.tick();
          throw new GameError("Время вышло", 409);
        }
        if (m.phraseStage) {
          this.playPhrase(r, p, type, b);
          break;
        }
        if (type === "gradeGuess" || type === "finishPhrasePrep")
          throw new GameError("Оценка догадки недоступна", 409);
        if (m.phraseRounds) {
          const speaker = m.order[m.round - 1];
          const text = typeof b.prompt === "string" ? b.prompt.trim() : "";
          if (!text || text.length > 300)
            throw new GameError("Введите от 1 до 300 символов");
          if (type === "guess") {
            if (speaker === p.id)
              throw new GameError("Сейчас вы объясняете", 403);
            const round = m.phraseRounds[m.round - 1];
            if (!matchesPhrase(round.phrase, text))
              throw new GameError("Пока не угадали. Попробуйте ещё!");
            round.winner = p.id;
            this.endPhraseRound(r);
          } else {
            if (speaker !== p.id)
              throw new GameError("Сейчас объясняет другой игрок", 403);
            if (this.current(r).some((t) => t.status === "pending"))
              throw new GameError("Дождитесь картинки");
            if (this.current(r).filter((t) => t.outputImageId).length >= 4)
              throw new GameError(
                "Уже созданы все четыре картинки этого раунда",
                409,
              );
            const turn: Turn = {
              id: randomUUID(),
              round: m.round,
              roundId: m.roundId,
              chain: m.round - 1,
              playerId: p.id,
              stage: "image",
              status: "waiting",
              attempts: 0,
              auto: false,
              modifierOutcome: "none",
            };
            this.submit(turn, text);
            m.turns.push(turn);
          }
          break;
        }
        if (type === "guess") throw new GameError("В этом режиме нет догадок");
        const t = this.current(r).find((t) => t.playerId === p.id)!;
        if (t.status !== "waiting") break;
        const prompt = typeof b.prompt === "string" ? b.prompt.trim() : "";
        if (!prompt || [...prompt].length > imagePromptLimit)
          throw new GameError(`Введите от 1 до ${imagePromptLimit} символов`);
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
        this.botControlUntil.delete(p.id);
        p.tokenHash = "";
        this.connections.delete(p.id);
        if (r.phase === "LOBBY")
          r.players = r.players.filter((x) => x.id !== p.id);
        if (r.hostId === p.id) {
          const successor =
            r.players.find((x) => !x.bot && !x.left && this.isConnected(x)) ||
            r.players.find((x) => !x.bot && !x.left);
          if (successor) r.hostId = successor.id;
          else if (r.phase === "LOBBY") r.phase = "CLOSED";
        }
        if (!r.players.some((x) => !x.bot && !x.left)) {
          this.removeRoom(r);
          return;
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
  private preparePhrases(r: Room) {
    const m = r.match!;
    const pool = [...r.phrasePool!];
    m.phraseStage = "prepare";
    m.round = 1;
    m.roundId = randomUUID();
    m.deadlineAt = this.now() + m.settings.writeSeconds * 1000;
    r.phase = "WRITING";
    m.order.forEach((playerId, i) => {
      const [phrase] = pool.splice(Math.floor(this.rng() * pool.length), 1);
      m.phraseRounds!.push({ phrase, botReadyAt: this.now() + 3000 });
      m.turns.push(this.phraseTurn(m.roundId, i + 1, playerId));
    });
  }
  private phraseTurn(roundId: string, round: number, playerId: string): Turn {
    return {
      id: randomUUID(),
      roundId,
      round,
      chain: round - 1,
      playerId,
      stage: "done",
      status: "waiting",
      attempts: 0,
      auto: false,
      modifierOutcome: "none",
    };
  }
  private phrasePrepDone(r: Room, round: number) {
    return (
      !!r.match!.phraseRounds![round - 1].ready ||
      r.match!.turns.filter((t) => t.round === round && t.outputImageId)
        .length >= phraseImageLimit
    );
  }
  private playPhrase(
    r: Room,
    p: Player,
    type: string,
    b: Record<string, unknown>,
  ) {
    const m = r.match!;
    const text = typeof b.prompt === "string" ? b.prompt.trim() : "";
    if (m.phraseStage === "prepare") {
      const last = m.turns.findLast((t) => t.playerId === p.id)!;
      const round = m.phraseRounds![last.round - 1];
      if (type === "finishPhrasePrep") {
        if (last.status === "pending")
          throw new GameError("Дождитесь картинки", 409);
        if (!m.turns.some((t) => t.playerId === p.id && t.outputImageId))
          throw new GameError("Сначала создайте картинку", 409);
        round.ready = true;
        this.advance(r);
        return;
      }
      if (type !== "submit")
        throw new GameError(
          "Угадывание начнётся после подготовки картинок",
          409,
        );
      if (!text || text.length > 300)
        throw new GameError("Введите от 1 до 300 символов");
      if (this.phrasePrepDone(r, last.round))
        throw new GameError("Подготовка ваших картинок завершена", 409);
      if (last.status === "pending")
        throw new GameError("Промпт уже отправлен", 409);
      if (repeatsPhrase(round.phrase, text))
        throw new GameError(
          "Добавьте детали сцены: где всё происходит, что делают герои или что есть вокруг.",
        );
      const turn = last.outputImageId
        ? this.phraseTurn(m.roundId, last.round, p.id)
        : last;
      turn.attempts = 0;
      turn.nextAttemptAt = undefined;
      turn.reason = undefined;
      this.submit(turn, text);
      if (turn !== last) m.turns.push(turn);
      return;
    }
    if (type === "submit" || type === "finishPhrasePrep")
      throw new GameError("Подготовка картинок завершилась", 409);
    const round = m.phraseRounds![m.round - 1];
    const speaker = m.order[m.round - 1];
    if (type === "gradeGuess") {
      if (speaker !== p.id)
        throw new GameError("Оценку даёт автор картинки", 403);
      const { feedback } = b;
      if (
        typeof feedback !== "number" ||
        !Number.isInteger(feedback) ||
        feedback < 0 ||
        feedback > 100
      )
        throw new GameError("Выберите целое число от 0 до 100");
      const guess = round.guesses?.find(
        (g) => g.id === b.guessId && g.feedback === undefined,
      );
      if (!guess) throw new GameError("Догадка уже недоступна", 409);
      guess.feedback = feedback;
      if (feedback === 100) {
        round.winner = guess.playerId;
        this.endPhraseRound(r);
      }
      return;
    }
    if (speaker === p.id) throw new GameError("Сейчас вы объясняете", 403);
    if (!text || text.length > 300)
      throw new GameError("Введите от 1 до 300 символов");
    const guesses = (round.guesses ??= []);
    if (guesses.some((g) => g.playerId === p.id && g.feedback === undefined))
      throw new GameError("Дождитесь оценки предыдущей догадки", 409);
    guesses.push({ id: randomUUID(), playerId: p.id, text });
  }
  private nextPhraseGuess(r: Room, firstRound: number) {
    const m = r.match!;
    m.phraseStage = "guess";
    m.generationDeadlineAt = undefined;
    m.manualWindow = undefined;
    for (let n = firstRound; n <= m.order.length; n++) {
      const round = m.phraseRounds![n - 1];
      if (m.turns.some((t) => t.round === n && t.outputImageId)) {
        m.round = n;
        m.roundId = randomUUID();
        m.deadlineAt = this.now() + m.settings.writeSeconds * 1000;
        round.botReadyAt = this.now() + 3000;
        r.phase = "WRITING";
        return;
      }
      round.skipped = true;
    }
    m.round = m.order.length;
    r.phase = "FINISHED";
  }
  endPhraseRound(r: Room) {
    const m = r.match!;
    if (m.phraseStage === "guess") {
      this.nextPhraseGuess(r, m.round + 1);
      return;
    }
    for (const t of this.current(r))
      if (!terminal(t)) this.fallback(t, "round_ended");
    if (m.round === m.order.length) r.phase = "FINISHED";
    else this.nextRound(r);
  }
  nextRound(r: Room) {
    const m = r.match!;
    m.round++;
    m.roundId = randomUUID();
    m.deadlineAt = this.now() + m.settings.writeSeconds * 1000;
    m.generationDeadlineAt = undefined;
    m.manualWindow = undefined;
    r.phase = "WRITING";
    if (m.phraseRounds) {
      const used = new Set(m.phraseRounds.map((x) => x.phrase));
      const pool = r.phrasePool!.filter((x) => !used.has(x));
      m.phraseRounds.push({
        botReadyAt: this.now() + 3000,
        phrase: pool[Math.floor(this.rng() * pool.length)],
      });
      return;
    }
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
        playerId: m.phrases
          ? m.order[chain]
          : assignment(m.order, chain, m.round),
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
  requestManual(t: Turn) {
    t.effectivePrompt ??= t.originalPrompt;
    if (t.modifierOutcome === "pending") t.modifierOutcome = "not_applied";
    t.running = false;
    t.stage = "manual";
    t.nextAttemptAt = undefined;
  }
  advance(r: Room) {
    if (
      r.pausedAt !== undefined ||
      (r.match?.phraseRounds && r.match.phraseStage !== "prepare") ||
      !["WRITING", "GENERATING"].includes(r.phase)
    )
      return;
    const m = r.match!,
      turns = this.current(r);
    if (
      r.phase === "WRITING" &&
      (m.phraseStage === "prepare"
        ? this.now() >= m.deadlineAt ||
          m.order.every((_, i) => this.phrasePrepDone(r, i + 1))
        : turns.every((t) => t.status !== "waiting"))
    ) {
      if (m.phraseStage === "prepare") {
        for (const t of turns)
          if (t.status === "waiting") this.fallback(t, "timeout");
      }
      r.phase = "GENERATING";
      m.generationDeadlineAt = this.now() + this.config.generationMs;
    }
    if (
      r.phase === "GENERATING" &&
      !m.manualWindow &&
      turns.some((t) => t.stage === "manual" && t.status === "pending")
    ) {
      m.manualWindow = true;
      m.generationDeadlineAt = Math.max(
        m.generationDeadlineAt!,
        this.now() + 300_000,
      );
    }
    if (r.phase === "GENERATING" && turns.every(terminal)) {
      if (m.phraseStage === "prepare") {
        this.nextPhraseGuess(r, 1);
      } else if (m.round === m.order.length) {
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
      const present = r.players.filter((p) => !p.bot && !p.left);
      if (
        !present.some((p) => this.isConnected(p)) &&
        (!present.length ||
          now - Math.max(...present.map((p) => p.disconnectedAt)) >=
            this.config.emptyRoomMs)
      ) {
        this.removeRoom(r);
        continue;
      }
      if (r.phase === "CLOSED" || r.pausedAt !== undefined) continue;
      this.playBots(r);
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
      if (
        r.phase === "WRITING" &&
        r.match?.phraseRounds &&
        now >= r.match.deadlineAt
      ) {
        if (r.match.phraseStage !== "prepare") {
          this.endPhraseRound(r);
          changed = true;
        }
      } else if (r.phase === "WRITING" && this.now() >= r.match!.deadlineAt) {
        for (const t of this.current(r).filter((t) => t.status === "waiting")) {
          if (t.round === 1 && !r.match?.phrases)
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
        const manual = !r.match!.manualWindow && this.canUseManual(r);
        for (const t of this.current(r))
          if (!terminal(t)) {
            if (manual && t.originalPrompt) this.requestManual(t);
            else this.fallback(t, "round_timeout");
          }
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
      theme: r.theme,
      pausedAt: r.pausedAt,
      code: r.code,
      name: r.name,
      phase: r.phase,
      version: r.version,
      serverNow: this.now(),
      selfId: p.id,
      hostId: r.hostId,
      demo: this.demoFor(r),
      settings: m?.settings || r.settings,
      players: r.players.map((x) => ({
        id: x.id,
        nickname: x.nickname,
        bot: x.bot,
        avatarId: x.avatarId,
        avatarImage: x.avatarImage,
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
      if (m.phraseRounds && r.phase !== "CLOSED") {
        const speaker = m.order[m.round - 1];
        const images = (n: number) =>
          m.turns
            .filter((t) => t.round === n && t.outputImageId)
            .map((t) => t.outputImageId!);
        if (m.phraseStage === "prepare") {
          const own = turns.findLast((t) => t.playerId === p.id)!;
          v.deadlineAt =
            r.phase === "GENERATING" ? m.generationDeadlineAt : m.deadlineAt;
          v.phraseGame = {
            stage: "prepare",
            speaker: p.id,
            phrase: displayPhrase(m.phraseRounds[own.round - 1].phrase),
            images: images(own.round),
            pending: own.status === "pending",
            preparation: {
              ready: m.order.filter((_, i) => this.phrasePrepDone(r, i + 1))
                .length,
              total: m.order.length,
              failed: terminal(own) && !own.outputImageId,
              done: this.phrasePrepDone(r, own.round),
            },
            history: [],
          };
          return v;
        }
        const round = m.phraseRounds[m.round - 1];
        v.phraseGame = {
          stage: m.phraseStage,
          speaker,
          phrase:
            speaker === p.id
              ? displayPhrase(m.phraseRounds[m.round - 1].phrase)
              : undefined,
          images: images(m.round),
          pending: turns.some((t) => t.status === "pending"),
          guesses: round.guesses?.filter(
            (g) =>
              g.feedback !== undefined ||
              speaker === p.id ||
              g.playerId === p.id,
          ),
          history: m.phraseRounds
            .slice(0, r.phase === "FINISHED" ? m.round : m.round - 1)
            .map((round, i) => ({
              speaker: m.order[i],
              phrase: displayPhrase(round.phrase),
              winner: round.winner,
              skipped: round.skipped,
              images: images(i + 1),
              guesses: round.guesses,
            })),
        };
        return v;
      }
      if (["WRITING", "GENERATING"].includes(r.phase)) {
        const t = turns.find((t) => t.playerId === p.id)!;
        v.ownTask = {
          phrase: m.phrases?.[p.id],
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
            phrase: m.phrases?.[m.order[chain]],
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
                  avatarImage: author.avatarImage,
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
      v.phraseGame?.images.includes(id) ||
      v.phraseGame?.history.some((h) => h.images.includes(id)) ||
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
