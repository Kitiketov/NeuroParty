import { it, expect } from "vitest";
import { rmSync } from "node:fs";
import { createApp } from "../server/app.js";
import { Engine } from "../server/engine.js";
import { config, setup } from "./helpers.js";
import { standardPhrases } from "../server/phrases.js";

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
it("Пятая подсказка отклоняется, в новом раунде лимит доступен снова", () => {
  const s = setup();
  try {
    s.cmd("settings", {
      gameMode: "phrases",
      writeSeconds: 30,
      modifierMode: "individual",
    });
    s.cmd("start");
    const m = s.room.match!,
      p = s.room.players.find((p) => p.id === m.order[0])!;
    const submit = () =>
      s.cmd(
        "submit",
        { matchId: m.id, roundId: m.roundId, prompt: "Промпт" },
        p,
      );
    for (let i = 0; i < 4; i++) {
      submit();
      const turn = m.turns.at(-1)!;
      turn.status = "success";
      turn.outputImageId = String(i);
    }
    expect(submit).toThrow("четыре");
    s.engine.endPhraseRound(s.room);
    s.cmd(
      "submit",
      { matchId: m.id, roundId: m.roundId, prompt: "Новый промпт" },
      s.room.players.find((p) => p.id === m.order[1])!,
    );
    expect(s.engine.current(s.room)).toHaveLength(1);
  } finally {
    s.close();
  }
});
