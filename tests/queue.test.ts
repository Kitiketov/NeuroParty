import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { setup, until } from "./helpers.js";
import { AIError, MockImage, MockText } from "../server/ai.js";
import { JobQueue } from "../server/queue.js";
it("Зависший адаптер освобождает слот по таймауту, поздний результат игнорируется", async () => {
  const s = setup();
  s.c.imageTimeout = 25;
  let resolveLate!: (b: Buffer) => void;
  const q = new JobQueue(s.engine, {
    text: new MockText(),
    image: {
      generate() {
        return new Promise<Buffer>((r) => {
          resolveLate = r;
        });
      },
    },
  });
  try {
    s.cmd("start");
    const t = s.engine.current(s.room)[0];
    s.engine.submit(t, "Тест");
    q.pump();
    await until(() => t.status === "fallback");
    expect(q.active.size).toBe(0);
    resolveLate(Buffer.from("late"));
    await new Promise((r) => setTimeout(r, 10));
    expect(t.status).toBe("fallback");
    expect(t.outputImageId).toBeUndefined();
  } finally {
    q.stop();
    s.close();
  }
});
it("Два матча по 8 игроков: 128 результатов, отдельные лимиты и полный цикл", async () => {
  const s = setup(8, Math.random);
  let imageActive = 0,
    textActive = 0,
    imagePeak = 0,
    textPeak = 0,
    imageCalls = 0,
    textCalls = 0;
  const mock = new MockImage();
  const q = new JobQueue(s.engine, {
    text: {
      async rewrite(i, signal) {
        textActive++;
        textPeak = Math.max(textPeak, textActive);
        textCalls++;
        await new Promise((r) => setTimeout(r, 3));
        const text = await new MockText().rewrite(i, signal);
        textActive--;
        return text;
      },
    },
    image: {
      async generate(p, signal) {
        imageActive++;
        imagePeak = Math.max(imagePeak, imageActive);
        imageCalls++;
        const image = await mock.generate(p, signal);
        imageActive--;
        return image;
      },
    },
  });
  try {
    const second = s.engine.create("Хост 2", 0, "Другая");
    for (let i = 1; i < 8; i++) s.engine.join(second.room, `Друг ${i}`, i);
    for (const r of [s.room, second.room])
      s.engine.command(r, r.players[0], "start", {
        commandId: randomUUID(),
        expectedVersion: r.version,
      });
    for (let round = 1; round <= 8; round++) {
      for (const r of [s.room, second.room])
        for (const p of r.players)
          s.engine.command(r, p, "submit", {
            commandId: randomUUID(),
            matchId: r.match!.id,
            roundId: r.match!.roundId,
            prompt: `Сцена ${round} для ${p.nickname}`,
          });
      q.pump();
      await until(() =>
        [s.room, second.room].every(
          (r) => r.match!.round > round || r.phase === "REVEAL",
        ),
      );
    }
    expect(imageCalls).toBe(128);
    expect(textCalls).toBeGreaterThan(16);
    expect(imagePeak).toBeLessThanOrEqual(4);
    expect(textPeak).toBeLessThanOrEqual(4);
    expect(s.room.match!.turns.every((t) => t.status === "success")).toBe(true);
    expect(second.room.match!.turns.every((t) => t.status === "success")).toBe(
      true,
    );
    expect(s.room.match!.turns[0].outputImageId).not.toBe(
      second.room.match!.turns[0].outputImageId,
    );
    expect(
      s.engine.canSeeImage(
        s.room,
        s.player,
        second.room.match!.turns[0].outputImageId!,
      ),
    ).toBe(false);
  } finally {
    q.stop();
    s.close();
  }
}, 30000);
it("Повтор изображения не повторяет rewrite; отказ не обходит безопасность", async () => {
  const s = setup();
  let textCalls = 0,
    imageCalls = 0;
  const q = new JobQueue(s.engine, {
    text: {
      async rewrite() {
        textCalls++;
        return "Изменённый текст";
      },
    },
    image: {
      async generate() {
        imageCalls++;
        if (imageCalls === 1) throw new AIError("rate_limit", 1);
        throw new AIError("rejected");
      },
    },
  });
  try {
    s.cmd("start");
    const t = s.engine.current(s.room)[0];
    t.modifierId = "hallucination";
    s.engine.submit(t, "Исходник");
    q.pump();
    await until(() => !q.active.size && !!t.nextAttemptAt);
    s.setTime(t.nextAttemptAt! + 1);
    q.pump();
    await until(() => t.status === "rejected");
    expect(textCalls).toBe(1);
    expect(imageCalls).toBe(2);
    expect(t.originalPrompt).toBeUndefined();
    expect(t.effectivePrompt).toBeUndefined();
  } finally {
    q.stop();
    s.close();
  }
});
it("Timeout image с неопределённым исходом не повторяется", async () => {
  const s = setup();
  let calls = 0;
  const q = new JobQueue(s.engine, {
    text: new MockText(),
    image: {
      async generate() {
        calls++;
        throw new AIError("timeout");
      },
    },
  });
  try {
    s.cmd("start");
    const t = s.engine.current(s.room)[0];
    s.engine.submit(t, "Исходник");
    q.pump();
    await until(() => t.status === "fallback");
    expect(calls).toBe(1);
    expect(t.reason).toBe("timeout");
  } finally {
    q.stop();
    s.close();
  }
});
