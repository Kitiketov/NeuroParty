import { it, expect } from "vitest";
import { rmSync } from "node:fs";
import { createApp } from "../server/app.js";
import { Engine } from "../server/engine.js";
import { config, setup } from "./helpers.js";
import { standardPhrases } from "../server/phrases.js";
import type { Player } from "../server/model.js";

it("Админ управляет комнатами, временем и фразами, сброс удаляет игровые данные", async () => {
  const c = config(),
    { app, engine } = await createApp(c);
  try {
    const login = await app.inject({
      method: "POST",
      url: "/api/admin/login",
      payload: { code: "NeuroParty" },
    });
    const cookie = String(login.headers["set-cookie"]).split(";")[0];
    const post = (path: string, payload: Record<string, unknown>) =>
      app.inject({
        method: "POST",
        url: "/api/admin/" + path,
        headers: { cookie },
        payload,
      });
    const { room, player } = engine.create("Ведущий", 0, "Тест");
    expect(
      (await post(room.code + "/remove-phrase", { phrase: standardPhrases[0] }))
        .statusCode,
    ).toBe(400);
    expect(
      (await post("global/phrase", { phrase: "Тестовая фраза" })).statusCode,
    ).toBe(200);
    expect(engine.create("Друг", 0, "").room.phrasePool).toContain(
      "Тестовая фраза",
    );
    expect(
      (await post(room.code + "/remove-phrase", { phrase: standardPhrases[0] }))
        .statusCode,
    ).toBe(200);
    expect(room.phrasePool).toHaveLength(8);
    const guest = engine.join(room, "Гость", 1);
    engine.join(room, "Друг", 2);
    engine.command(room, player, "start", {
      commandId: "start",
      expectedVersion: room.version,
    });
    const m = room.match!,
      act = (action: string, extra = {}) =>
        post(room.code + "/action", { action, roundId: m.roundId, ...extra });
    const before = m.deadlineAt;
    expect((await act("pause")).statusCode).toBe(200);
    expect(engine.view(room, player).pausedAt).toBeDefined();
    expect((await act("time", { seconds: 25 })).statusCode).toBe(200);
    expect(m.deadlineAt).toBe(before + 25000);
    expect((await act("resume")).statusCode).toBe(200);
    expect((await act("theme", { theme: "ocean" })).statusCode).toBe(200);
    expect(engine.view(room, player).theme).toBe("ocean");
    expect((await act("kick", { id: guest.player.id })).statusCode).toBe(200);
    expect(() => engine.authenticate(room, guest.token)).toThrow();
    expect((await act("stop")).statusCode).toBe(200);
    expect(room.phase).toBe("LOBBY");
    expect(room.players.length).toBe(2);
    expect(new Engine(engine.store, c).get(room.code).phrasePool).toEqual(
      standardPhrases,
    );
    expect((await post("reset", {})).statusCode).toBe(200);
    expect(engine.rooms.size).toBe(0);
    expect(engine.store.load()).toEqual([]);
    expect(engine.globalPhrases).toEqual(standardPhrases);
    expect((await post("reset", {})).statusCode).toBe(403);
  } finally {
    await app.close();
    rmSync(c.dataDir, { recursive: true, force: true });
  }
});
it("Игрок готов после двух картинок или ручного завершения с одной", () => {
  const s = setup();
  try {
    s.cmd("settings", {
      gameMode: "phrases",
      writeSeconds: 30,
      modifierMode: "individual",
    });
    s.cmd("start");
    const m = s.room.match!;
    const args = () => ({ matchId: m.id, roundId: m.roundId });
    const submit = (p: Player, prompt = "Чёрно-белый рисунок на стене") =>
      s.cmd("submit", { ...args(), prompt }, p);
    const author = s.room.players.find((p) => p.id === m.order[0])!;
    const exact = s.engine.view(s.room, author).phraseGame!.phrase!;
    expect(() => submit(author, exact)).toThrow("Добавьте детали сцены");
    expect(m.turns[0].status).toBe("waiting");
    for (const [i, p] of s.room.players.entries()) {
      submit(p);
      expect(() => submit(p)).toThrow("уже отправлен");
      expect(() => s.cmd("finishPhrasePrep", args(), p)).toThrow(
        "Дождитесь картинки",
      );
      const turn = m.turns.find((t) => t.playerId === p.id)!;
      turn.status = "success";
      turn.outputImageId = String(i);
    }
    s.engine.advance(s.room);
    expect(m.phraseStage).toBe("prepare");
    for (const p of s.room.players.filter((p) => p !== author)) {
      s.cmd("finishPhrasePrep", args(), p);
      expect(() => submit(p)).toThrow("завершена");
    }
    submit(author, "Сцена на закате");
    const second = m.turns.at(-1)!;
    expect(second.playerId).toBe(author.id);
    expect(second.round).toBe(1);
    second.status = "fallback";
    submit(author, "Сцена под дождём");
    expect(m.turns.at(-1)).toBe(second);
    second.status = "success";
    second.outputImageId = "second";
    const guesser = s.room.players.find((p) => p !== author)!;
    expect(s.engine.canSeeImage(s.room, guesser, "second")).toBe(false);
    expect(() => submit(author)).toThrow("завершена");
    s.engine.advance(s.room);
    expect(m.phraseStage).toBe("guess");
    expect(() => submit(s.player)).toThrow("завершилась");
    expect(s.engine.current(s.room)).toHaveLength(2);
    expect(s.engine.canSeeImage(s.room, guesser, "second")).toBe(true);
  } finally {
    s.close();
  }
});
