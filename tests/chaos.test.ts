import { describe, it, expect } from "vitest";
import {
  assignment,
  chooseModifier,
  schedules,
  catalog,
} from "../server/chaos.js";
describe("Распределение и нейрохаос", () => {
  for (let n = 3; n <= 8; n++)
    it(`${n} игроков: каждая цепочка посещается ровно один раз`, () => {
      const players = Array.from({ length: n }, (_, i) => String(i));
      for (let c = 0; c < n; c++)
        expect(
          new Set(
            Array.from({ length: n }, (_, r) => assignment(players, c, r + 1)),
          ).size,
        ).toBe(n);
      for (let r = 1; r <= n; r++)
        expect(
          new Set(players.map((_, c) => assignment(players, c, r))).size,
        ).toBe(n);
      expect(schedules[n]).toHaveLength(n);
      expect(schedules[n][0]).toBe(0);
      expect(schedules[n].at(-1)).toBe(100);
    });
  it("Точные расписания", () =>
    expect(schedules).toEqual({
      3: [0, 60, 100],
      4: [0, 35, 70, 100],
      5: [0, 25, 50, 80, 100],
      6: [0, 25, 35, 60, 80, 100],
      7: [0, 25, 35, 50, 70, 80, 100],
      8: [0, 25, 35, 50, 60, 70, 80, 100],
    }));
  it("Границы вероятности и исключение повтора", () => {
    expect(
      chooseModifier(0, undefined, () => {
        throw Error("RNG at zero");
      }),
    ).toBeUndefined();
    expect(chooseModifier(25, undefined, () => 0.5)).toBeUndefined();
    expect(chooseModifier(25, undefined, () => 0)).toBe("amnesia");
    expect(chooseModifier(100, undefined, () => 0.999999)).toBe("role_swap");
    for (const m of catalog)
      expect(chooseModifier(100, m.id, () => 0.1)).not.toBe(m.id);
  });
  it("Веса на 100 тысячах детерминированных выборов", () => {
    let seed = 17;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const counts: Record<string, number> = {};
    for (let i = 0; i < 100000; i++) {
      const m = chooseModifier(100, undefined, rng)!;
      counts[m] = (counts[m] || 0) + 1;
    }
    [0.1, 0.25, 0.25, 0.2, 0.2].forEach((weight, i) =>
      expect(counts[catalog[i].id] / 100000).toBeCloseTo(weight, 2),
    );
  });
});
