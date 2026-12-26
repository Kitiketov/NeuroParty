import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { setup } from "./helpers.js";
import { Engine } from "../server/engine.js";
import { Store } from "../server/store.js";
import { timers } from "../shared/types.js";
describe("Игровой движок", () => {
  it("Обычный режим убирает эффекты, ползунок задаёт предел хаоса", () => {
    const s = setup();
    try {
      const settings = {
        writeSeconds: 60,
        modifierMode: "shared",
        chaosMax: 50,
      } as const;
      for (const gameMode of ["classic", "chaos"] as const) {
        const { room, player } = s.engine.create("Ведущий", 0, "", {
          ...settings,
          gameMode,
        });
        s.engine.join(room, "Друг 1", 1);
        s.engine.join(room, "Друг 2", 2);
        s.cmd("start", {}, player, room);
        for (let round = 1; round <= 3; round++) {
          const view = s.engine.view(room, player);
          expect(view.settings).toMatchObject({ ...settings, gameMode });
          expect(view.chaos?.level).toBe(
            gameMode === "classic" ? 0 : [0, 30, 50][round - 1],
          );
          for (const t of s.engine.current(room)) {
            if (gameMode === "classic") expect(t.modifierId).toBeUndefined();
            t.status = "success";
          }
          s.engine.advance(room);
        }
      }
    } finally {
      s.close();
    }
  });
  it("Настройки только ведущему, фиксируются на матч", () => {
    const s = setup();
    try {
      expect(() =>
        s.cmd(
          "settings",
          { writeSeconds: 30, modifierMode: "shared" },
          s.room.players[1],
        ),
      ).toThrow();
      for (const time of timers) {
        s.cmd("settings", { writeSeconds: time, modifierMode: "shared" });
        expect(s.room.settings.writeSeconds).toBe(time);
      }
      expect(() =>
        s.cmd("settings", { writeSeconds: 45, modifierMode: "shared" }),
      ).toThrow();
      s.cmd("start");
      expect(s.room.match!.settings).toEqual({
        writeSeconds: 180,
        modifierMode: "shared",
      });
      expect(() =>
        s.cmd("settings", { writeSeconds: 30, modifierMode: "individual" }),
      ).toThrow();
    } finally {
      s.close();
    }
  });
  it("Дубликат отправки, граница дедлайна, пропуск, восстановление", () => {
    const s = setup();
    try {
      s.engine.connected(s.room, s.player, 1);
      s.cmd("start");
      const m = s.room.match!;
      const commandId = randomUUID();
      const b = {
        commandId,
        matchId: m.id,
        roundId: m.roundId,
        prompt: "Кот на Луне",
      };
      s.engine.command(s.room, s.player, "submit", b);
      s.engine.command(s.room, s.player, "submit", b);
      expect(m.turns.filter((t) => t.status === "pending")).toHaveLength(1);
      s.setTime(m.deadlineAt);
      expect(() =>
        s.cmd(
          "submit",
          { matchId: m.id, roundId: m.roundId, prompt: "Поздно" },
          s.room.players[1],
        ),
      ).toThrow("Время вышло");
      expect(m.turns.filter((t) => t.auto)).toHaveLength(2);
      expect(s.room.phase).toBe("GENERATING");
      for (const t of m.turns) s.engine.fallback(t, "invalid_response");
      s.engine.advance(s.room);
      expect(m.round).toBe(2);
      expect(s.engine.view(s.room, s.player).ownTask?.kind).toBe("recovery");
      s.setTime(m.deadlineAt);
      s.engine.tick();
      expect(m.round).toBe(3);
      expect(
        m.turns
          .filter((t) => t.round === 2)
          .every((t) => t.status === "skipped"),
      ).toBe(true);
    } finally {
      s.close();
    }
  });
  it("Приватный DTO скрывает историю, чужие промпты и будущие изображения", () => {
    const s = setup();
    try {
      s.cmd("start");
      for (const t of s.room.match!.turns) {
        t.originalPrompt = `secret-${t.playerId}`;
        t.effectivePrompt = "hidden rewrite";
        t.outputImageId = randomUUID();
        t.status = "success";
      }
      const current = s.engine
        .current(s.room)
        .find((t) => t.playerId === s.player.id)!;
      const v = s.engine.view(s.room, s.player);
      const json = JSON.stringify(v);
      expect(json).not.toContain("hidden rewrite");
      expect(json).not.toContain(
        s.room.match!.turns.find((t) => t.playerId !== s.player.id)!
          .originalPrompt,
      );
      expect(
        s.engine.canSeeImage(s.room, s.player, current.outputImageId!),
      ).toBe(false);
      s.engine.advance(s.room);
      expect(s.room.match!.round).toBe(2);
      const input = s.engine.view(s.room, s.player).ownTask!.inputImageId!;
      expect(s.engine.canSeeImage(s.room, s.player, input)).toBe(true);
      expect(
        s.engine.canSeeImage(s.room, s.player, current.outputImageId!),
      ).toBe(false);
    } finally {
      s.close();
    }
  });
  for (const mode of ["individual", "shared"] as const)
    it(`${mode}: назначения постоянны, нет повторов, последняя стадия у всех`, () => {
      const s = setup(8);
      try {
        s.cmd("settings", { writeSeconds: 30, modifierMode: mode });
        s.cmd("start");
        const prior = new Map<number, string | undefined>();
        for (let round = 1; round <= 8; round++) {
          const turns = s.engine.current(s.room);
          if (mode === "shared")
            expect(new Set(turns.map((t) => t.modifierId)).size).toBe(1);
          for (const t of turns) {
            if (round === 1) expect(t.modifierId).toBeUndefined();
            if (round === 8) expect(t.modifierId).toBeDefined();
            if (t.modifierId) expect(t.modifierId).not.toBe(prior.get(t.chain));
            prior.set(t.chain, t.modifierId);
            t.status = "success";
            t.stage = "done";
          }
          s.engine.advance(s.room);
        }
        expect(s.room.phase).toBe("REVEAL");
        expect(s.room.match!.turns).toHaveLength(64);
      } finally {
        s.close();
      }
    });
  it("Общий финал, запрет преждевременного раскрытия, повтор и новая игра", () => {
    const s = setup();
    try {
      s.cmd("start");
      expect(() => s.cmd("next")).toThrow();
      for (let r = 0; r < 3; r++) {
        for (const t of s.engine.current(s.room)) {
          t.status = "success";
          t.originalPrompt = "Идея";
          t.effectivePrompt = "Изменённая идея";
        }
        s.engine.advance(s.room);
      }
      expect(
        s.engine.view(s.room, s.player).reveal!.chains[0].turns,
      ).toHaveLength(1);
      expect(() => s.cmd("next", {}, s.room.players[1])).toThrow();
      expect(() => s.cmd("nextChain")).toThrow();
      const b = { commandId: randomUUID(), expectedVersion: s.room.version };
      s.engine.command(s.room, s.player, "next", b);
      s.engine.command(s.room, s.player, "next", b);
      expect(s.room.match!.revealStep).toBe(1);
      for (let c = 0; c < 3; c++) {
        while (s.room.match!.revealStep < 2) s.cmd("next");
        if (c < 2) s.cmd("nextChain");
      }
      expect(s.room.phase).toBe("FINISHED");
      s.cmd("return");
      expect(s.room.phase).toBe("LOBBY");
      s.cmd("settings", { writeSeconds: 60, modifierMode: "shared" });
      s.cmd("start");
      expect(s.room.match!.settings.writeSeconds).toBe(60);
    } finally {
      s.close();
    }
  });
  it("Сессии, настройки, назначения и очередь переживают рестарт без повторной платной генерации", () => {
    const s = setup();
    s.cmd("settings", { writeSeconds: 90, modifierMode: "shared" });
    s.cmd("start");
    const turns = s.engine.current(s.room);
    s.engine.submit(turns[0], "Раз");
    turns[0].running = true;
    turns[0].stage = "image";
    s.engine.submit(turns[1], "Два");
    s.engine.save(s.room);
    const saved = JSON.stringify(turns.map((t) => t.modifierId));
    s.store.close();
    const store2 = new Store(s.c.dataDir);
    try {
      const next = new Engine(store2, s.c, () => 1_000_001);
      const r = next.get(s.room.code);
      expect(r.match!.settings.writeSeconds).toBe(90);
      expect(r.players[0].tokenHash).toBe(s.player.tokenHash);
      expect(r.match!.turns[0].status).toBe("fallback");
      expect(r.match!.turns[1].status).toBe("pending");
      expect(JSON.stringify(r.match!.turns.map((t) => t.modifierId))).toBe(
        saved,
      );
    } finally {
      store2.close();
    }
  });
  it("Ведущий передаётся через 30 секунд, число мест остаётся фиксированным", () => {
    const s = setup();
    try {
      s.engine.connected(s.room, s.room.players[1], 1);
      s.cmd("start");
      s.setTime(1_030_001);
      s.engine.tick();
      expect(s.room.hostId).toBe(s.room.players[1].id);
      expect(s.room.match!.order).toHaveLength(3);
    } finally {
      s.close();
    }
  });
  it("Дедлайн генерации не блокирует матч и не раскрывает отказанный текст", () => {
    const s = setup();
    try {
      s.engine.connected(s.room, s.player, 1);
      s.cmd("start");
      for (const t of s.engine.current(s.room)) s.engine.submit(t, "Данные");
      s.engine.advance(s.room);
      const first = s.engine.current(s.room)[0];
      s.engine.fallback(first, "content_rejected", true);
      expect(first.originalPrompt).toBeUndefined();
      expect(first.outputImageId).toBeUndefined();
      s.setTime(s.room.match!.generationDeadlineAt!);
      s.engine.tick();
      expect(s.room.match!.round).toBe(2);
      expect(
        s.room
          .match!.turns.filter((t) => t.round === 1)
          .every((t) => ["fallback", "rejected"].includes(t.status)),
      ).toBe(true);
    } finally {
      s.close();
    }
  });
  it("Новые комнаты открываются, пустые игры закрываются, подключённые остаются", () => {
    const s = setup();
    try {
      const lobby = s.engine.create("Ведущий", 0, "Пустое лобби").room;
      const occupied = s.engine.create("Ведущий", 0, "Открытое лобби");
      const finished = s.engine.create("Ведущий", 0, "Завершённая игра").room;
      finished.phase = "FINISHED";
      s.engine.connected(occupied.room, occupied.player, 1);
      s.engine.connected(s.room, s.player, 1);
      s.cmd("start");
      const pending = s.engine.current(s.room)[0];
      s.engine.submit(pending, "Робот");
      pending.running = true;

      s.setTime(s.room.lastActivityAt + s.c.emptyRoomMs - 1);
      s.engine.connected(s.room, s.player, -1);
      s.engine.tick();
      expect(lobby.phase).toBe("LOBBY");
      expect(s.room.phase).not.toBe("CLOSED");

      s.setTime(s.room.lastActivityAt + s.c.emptyRoomMs);
      s.engine.tick();
      expect(lobby.phase).toBe("CLOSED");
      expect(occupied.room.phase).toBe("LOBBY");
      expect(s.engine.rooms.has(finished.code)).toBe(false);
      expect(s.room.phase).toBe("CLOSED");
      expect(pending).toMatchObject({
        status: "fallback",
        reason: "room_empty",
        running: false,
      });
      expect(s.store.load().find(({ id }) => id === s.room.id)).toBeUndefined();
      expect(() => s.engine.get(s.room.code)).toThrow("Комната не найдена");
      expect(s.engine.get(occupied.room.code).phase).toBe("LOBBY");
    } finally {
      s.close();
    }
  });
});

it("Фразы и картинки скрыты до угадывания, догадки оценивает автор", () => {
  const s = setup(3, () => 0.99999);
  try {
    s.engine.connected(s.room, s.player, 1);
    s.cmd("settings", {
      gameMode: "phrases",
      writeSeconds: 30,
      modifierMode: "individual",
    });
    s.cmd("start");
    const m = s.room.match!;
    const [author, guesser, other] = m.order.map((id) =>
      s.room.players.find((p) => p.id === id)!,
    );
    const view = (p: typeof author) => s.engine.view(s.room, p).phraseGame!;
    const args = () => ({ roundId: m.roundId, matchId: m.id });
    expect(new Set(s.room.players.map((p) => view(p).phrase)).size).toBe(3);
    expect(() =>
      s.cmd("guess", { ...args(), prompt: "Догадка" }, guesser),
    ).toThrow("после подготовки");
    s.cmd("submit", { ...args(), prompt: "Описание" }, author);
    s.cmd("submit", { ...args(), prompt: "Описание" }, guesser);
    const [first, second] = m.turns;
    first.status = "success";
    first.outputImageId = "first-image";
    expect(s.engine.canSeeImage(s.room, guesser, first.outputImageId)).toBe(
      false,
    );
    s.setTime(m.deadlineAt);
    s.engine.tick();
    expect(s.room.phase).toBe("GENERATING");
    second.status = "success";
    second.outputImageId = "second-image";
    const prepArgs = args();
    s.engine.advance(s.room);
    expect(view(guesser)).toMatchObject({
      stage: "guess",
      images: ["first-image"],
    });
    expect(view(guesser).phrase).toBeUndefined();
    expect(s.engine.canSeeImage(s.room, guesser, second.outputImageId)).toBe(
      false,
    );
    expect(m.deadlineAt).toBe(1_060_000);
    expect(() =>
      s.cmd("guess", { ...prepArgs, prompt: "Догадка" }, guesser),
    ).toThrow("раунд уже закончился");
    s.cmd("guess", { ...args(), prompt: view(author).phrase }, guesser);
    const pending = view(author).guesses![0];
    expect(m.round).toBe(1);
    expect(view(other).guesses).toEqual([]);
    expect(() =>
      s.cmd("guess", { ...args(), prompt: "Дубликат" }, guesser),
    ).toThrow("Дождитесь оценки");
    expect(() =>
      s.cmd(
        "gradeGuess",
        { ...args(), guessId: pending.id, feedback: 100 },
        guesser,
      ),
    ).toThrow("автор картинки");
    for (const feedback of [-1, 101, 50.5, "hot"]) {
      expect(() =>
        s.cmd(
          "gradeGuess",
          { ...args(), guessId: pending.id, feedback },
          author,
        ),
      ).toThrow("целое число от 0 до 100");
    }
    s.cmd(
      "gradeGuess",
      { ...args(), guessId: pending.id, feedback: 0 },
      author,
    );
    expect(view(guesser).guesses?.[0].feedback).toBe(0);
    expect(view(other).guesses).toEqual([{ ...pending, feedback: 0 }]);
    expect(() =>
      s.cmd(
        "gradeGuess",
        { ...args(), guessId: pending.id, feedback: 100 },
        author,
      ),
    ).toThrow("уже недоступна");
    s.cmd("guess", { ...args(), prompt: "Новый вариант" }, guesser);
    expect(view(guesser).guesses?.map((guess) => guess.feedback)).toEqual([
      0,
      undefined,
    ]);
    expect(view(other).guesses?.map((guess) => guess.feedback)).toEqual([0]);
    s.cmd(
      "gradeGuess",
      { ...args(), guessId: view(author).guesses!.at(-1)!.id, feedback: 99 },
      author,
    );
    expect(m.round).toBe(1);
    expect(view(other).guesses?.map((guess) => guess.feedback)).toEqual([
      0, 99,
    ]);
    expect(view(other).history).toHaveLength(0);
    s.cmd("guess", { ...args(), prompt: "Точное попадание" }, guesser);
    s.cmd(
      "gradeGuess",
      {
        ...args(),
        guessId: view(author).guesses!.at(-1)!.id,
        feedback: 100,
      },
      author,
    );
    expect(m.round).toBe(2);
    expect(view(guesser).history[0].winner).toBe(guesser.id);
    expect(view(other).history[0].guesses).toMatchObject([
      { text: pending.text, feedback: 0 },
      { text: "Новый вариант", feedback: 99 },
      { text: "Точное попадание", feedback: 100 },
    ]);
    s.cmd("guess", { ...args(), prompt: "Последняя попытка" }, other);
    s.setTime(m.deadlineAt);
    s.engine.tick();
    expect(s.room.phase).toBe("FINISHED");
    expect(view(other).history[1].guesses?.[0]).toMatchObject({
      text: "Последняя попытка",
    });
    expect(view(other).history[1].guesses?.[0].feedback).toBeUndefined();
    expect(view(guesser).history[2].skipped).toBe(true);
  } finally {
    s.close();
  }
});
import {
  matchesPhrase,
  parsePhrase,
  repeatsPhrase,
} from "../server/phrases.js";
it("Распознаёт копии фразы и разрешает описания с деталями", () => {
  const phrase = "Бочка с | литэнерджи / Lit Energy / лит энерджи |";
  for (const prompt of [
    "Бочка с литэнерджи",
    "Б 0 ч к a, c л-и-т-э-н-е-р-д-ж-и!",
    "Бочка с Ｌｉｔ Energy",
    "Нарисуй картинку: Бочка с лит энерджи, пожалуйста",
    "Бочка с литэнержи",
  ])
    expect(repeatsPhrase(phrase, prompt)).toBe(true);
  expect(repeatsPhrase(phrase, "Бочка с литэнерджи под дождём")).toBe(false);
  expect(
    repeatsPhrase(phrase, "Ярко-красная ёмкость рядом с автоматом напитков"),
  ).toBe(false);
  expect(repeatsPhrase("Кот на стуле", "Нарисуй кота на стуле")).toBe(true);
});
it("Проверяет только явно перечисленные варианты", () => {
  const phrase = "Бочка с | литэнерджи / Lit Energy / лит энерджи |";
  for (const answer of [
    "БОЧКА С ЛИТЭНЕРДЖИ",
    "бочка с Lit Energy",
    "бочка с лит энерджи",
  ])
    expect(matchesPhrase(phrase, answer)).toBe(true);
  expect(matchesPhrase("Толстый бургер", "жирный бургер")).toBe(false);
  expect(matchesPhrase("| A / B | и | C / D |", "B и D")).toBe(true);
  expect(() => parsePhrase("| A / |")).toThrow();
});
