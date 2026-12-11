import type { Modifier, ModifierId, Settings } from "../shared/types.js";
export const schedules: Record<number, number[]> = {
  3: [0, 60, 100],
  4: [0, 35, 70, 100],
  5: [0, 25, 50, 80, 100],
  6: [0, 25, 35, 60, 80, 100],
  7: [0, 25, 35, 50, 70, 80, 100],
  8: [0, 25, 35, 50, 60, 70, 80, 100],
};
export const catalog: Modifier[] = [
  {
    id: "amnesia",
    name: "Амнезия",
    icon: "🫧",
    description: "Нейронка забудет часть деталей. Что останется от твоей идеи?",
  },
  {
    id: "hallucination",
    name: "Галлюцинация",
    icon: "🌀",
    description: "В знакомую сцену проберётся неожиданный объект или событие.",
  },
  {
    id: "substitution",
    name: "Подмена понятий",
    icon: "🔀",
    description: "Кто-то или что-то в твоём описании станет совсем другим.",
  },
  {
    id: "censorship",
    name: "Цензура",
    icon: "🫥",
    description: "Главный объект исчезнет из описания. Окружение останется.",
  },
  {
    id: "role_swap",
    name: "Перепутанные роли",
    icon: "🎭",
    description:
      "Кто на ком стоит? Нейронка поменяет участников сцены местами.",
  },
];
const chances: Record<number, number> = {
  0: 0,
  25: 0.5,
  35: 0.65,
  50: 0.75,
  60: 0.85,
  70: 0.95,
  80: 1,
  100: 1,
};
const labels: Record<number, string> = {
  0: "Всё под контролем",
  25: "Первые галлюцинации",
  35: "Нейронка чудит",
  50: "Что-то пошло не так",
  60: "Буга-буга",
  70: "Буга-буга на максималках",
  80: "Практически нейродеградация",
  100: "Алё-люну!",
};
const levels = Object.keys(chances).map(Number);
export function roundChaos(settings: Settings, players: number, round: number) {
  return settings.gameMode === "classic" || settings.gameMode === "phrases"
    ? 0
    : Math.round(
        (schedules[players][round - 1] * (settings.chaosMax ?? 100)) / 100,
      );
}
export const chaosLabel = (n: number) =>
  labels[levels.findLast((level) => level <= n)!];
function modifierChance(n: number) {
  const low = levels.findLast((level) => level <= n)!;
  const high = levels.find((level) => level > n);
  if (high === undefined || low === n) return chances[low];
  return (
    chances[low] + ((chances[high] - chances[low]) * (n - low)) / (high - low)
  );
}
export const intensity = (n: number) =>
  n < 50 ? "light" : n < 70 ? "medium" : n < 100 ? "strong" : "extreme";
export function chooseModifier(
  level: number,
  previous?: ModifierId,
  rng = Math.random,
): ModifierId | undefined {
  if (!level || rng() >= modifierChance(level)) return;
  const weights =
    level < 50
      ? [45, 35, 20, 0, 0]
      : level < 70
        ? [30, 35, 35, 0, 0]
        : level < 100
          ? [20, 25, 30, 15, 10]
          : [10, 25, 25, 20, 20];
  const eligible = catalog.map((m, i) => ({
    id: m.id,
    w: m.id === previous ? 0 : weights[i],
  }));
  let point = rng() * eligible.reduce((n, x) => n + x.w, 0);
  for (const m of eligible) {
    point -= m.w;
    if (point < 0) return m.id;
  }
  return eligible.filter((m) => m.w > 0).at(-1)!.id;
}
export const modifier = (id?: ModifierId) => catalog.find((m) => m.id === id);
export function assignment(order: string[], chain: number, round: number) {
  return order[(chain + round - 1) % order.length];
}
export function shuffled<T>(items: T[], rng = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
