import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { expect, it } from "vitest";
import { config, setup } from "./helpers.js";
import { createApp } from "../server/app.js";

it("Ведущий и администратор добавляют ботов и независимо играют за свои места", async () => {
  const c = config(),
    { app, engine } = await createApp(c);
  try {
    const { room, player, token } = engine.create("Ведущий", 0, "Тест", {
      gameMode: "classic",
      writeSeconds: 30,
      modifierMode: "individual",
    });
    const post = (
      url: string,
      cookie: string,
      payload: Record<string, unknown>,
    ) => app.inject({ method: "POST", url, headers: { cookie }, payload });
    const login = await post("/api/admin/login", "", { code: "NeuroParty" });
    const admin = String(login.headers["set-cookie"]).split(";")[0],
      host = "ng_" + room.code + "=" + token;
    const commands = "/api/rooms/" + room.code + "/commands",
      panel = "/api/admin/" + room.code;
    expect(
      (await post(commands, host, { type: "addBot", commandId: randomUUID() }))
        .statusCode,
    ).toBe(200);
    expect((await post(panel + "/add-bot", "", {})).statusCode).toBe(403);
    expect((await post(panel + "/add-bot", admin, {})).statusCode).toBe(200);
    expect(
      (
        await post(commands, host, {
          type: "start",
          commandId: randomUUID(),
          expectedVersion: room.version,
        })
      ).statusCode,
    ).toBe(200);
    const bot = room.players[1],
      seat = panel + "/bots/" + bot.id;
    const photo = await sharp({
      create: { width: 64, height: 64, channels: 3, background: "green" },
    })
      .png()
      .toBuffer();
    const profile = {
      nickname: "Фисташка",
      avatarImage: "data:image/png;base64," + photo.toString("base64"),
    };
    expect((await post(seat + "/profile", host, profile)).statusCode).toBe(403);
    expect(
      (await post(panel + "/bots/" + player.id + "/profile", admin, profile))
        .statusCode,
    ).toBe(404);
    expect((await post(seat + "/profile", admin, profile)).statusCode).toBe(
      200,
    );
    const visible = engine
      .view(room, player)
      .players.find((p) => p.id === bot.id)!;
    expect(visible.nickname).toBe(profile.nickname);
    expect(
      await sharp(
        Buffer.from(visible.avatarImage!.split(",")[1], "base64"),
      ).metadata(),
    ).toMatchObject({ width: 32, height: 32 });
    expect((await post(seat + "/view", admin, {})).json().selfId).toBe(bot.id);
    expect(
      (await post(panel + "/bots/" + player.id + "/view", admin, {}))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await post(seat + "/play", admin, {
          type: "submit",
          roundId: room.match!.roundId,
          matchId: room.match!.id,
          commandId: randomUUID(),
          prompt: "Тестовый ход",
        })
      ).json().ownTask.submitted,
    ).toBe(true);
    expect(engine.view(room, player).ownTask?.submitted).toBe(false);
    expect(engine.view(room, room.players[2]).ownTask?.submitted).toBe(false);
    await post(commands, host, { type: "leave", commandId: randomUUID() });
    expect(engine.rooms.has(room.code)).toBe(false);
  } finally {
    await app.close();
    rmSync(c.dataDir, { recursive: true, force: true });
  }
});
it.each([0.05, 0.5])(
  "Бот объясняет и получает одну общую попытку на раунд (%s)",
  (chance) => {
    const s = setup(1, () => 0);
    try {
      s.engine.connected(s.room, s.player, 1);
      s.cmd("addBot");
      s.cmd("addBot");
      s.cmd("settings", {
        gameMode: "phrases",
        writeSeconds: 30,
        modifierMode: "individual",
      });
      s.cmd("start");
      const m = s.room.match!,
        speaker = s.room.players.find((p) => p.id === m.order[0])!;
      expect(speaker.bot).toBe(true);
      s.setTime(1_003_000);
      s.engine.tick();
      const t = s.engine
        .current(s.room)
        .find((turn) => turn.playerId === speaker.id)!;
      expect(t.playerId).toBe(speaker.id);
      expect(t.status).toBe("pending");
      for (const turn of m.turns) {
        turn.status = "success";
        turn.outputImageId = turn.id;
      }
      for (const p of s.room.players)
        s.cmd("finishPhrasePrep", { matchId: m.id, roundId: m.roundId }, p);
      // Hand over the bot author's seat to exercise the other bot's guess.
      s.engine.botControlUntil.set(speaker.id, 1_020_000);
      s.engine.rng = () => chance;
      s.setTime(1_008_000);
      s.engine.tick();
      expect(m.round).toBe(1);
      expect(m.phraseRounds![0].botAttempted).toBe(true);
      s.engine.rng = () => 0;
      s.engine.tick();
      expect(m.phraseRounds![0].guesses ?? []).toHaveLength(
        chance < 0.1 ? 1 : 0,
      );
    } finally {
      s.close();
    }
  },
);
