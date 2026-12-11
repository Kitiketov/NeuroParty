export const standardPhrases = [
  "Кот на юпитере с миской риса",
  "Толстый бургер",
  "Большой дом заряжается от розетки",
  "Три бомжа мушкетёра",
  "Чайник едет на стуле",
  "Вонючий носок великана",
  "Бочка с | литэнерджи / Lit Energy / лит энерджи |",
  "Деньги пахнут",
];
export const normalizeAnswer = (s: string) =>
  s.normalize("NFC").trim().toLowerCase().replace(/\s+/gu, " ");
// Each position accepts exactly one of its listed word sequences.
export function parsePhrase(source: string): string[][] {
  const parts = source.trim().split("|");
  if (parts.length % 2 === 0)
    throw new Error("Закройте группу вариантов символом |");
  const slots = parts.flatMap((part, i) => {
    if (i % 2) {
      const options = part.split("/").map((s) => s.trim());
      if (options.some((s) => !s))
        throw new Error("Пустой вариант внутри группы");
      return [options];
    }
    if (part.includes("/"))
      throw new Error("Поместите варианты между символами |");
    return part.trim()
      ? part
          .trim()
          .split(/\s+/u)
          .map((word) => [word])
      : [];
  });
  if (!slots.length) throw new Error("Введите фразу");
  return slots;
}
export function matchesPhrase(source: string, guess: string) {
  const words = normalizeAnswer(guess).split(" ");
  let positions = new Set([0]);
  for (const options of parsePhrase(source)) {
    const next = new Set<number>();
    for (const option of options) {
      const tokens = normalizeAnswer(option).split(" ");
      for (const start of positions)
        if (tokens.every((word, i) => words[start + i] === word))
          next.add(start + tokens.length);
    }
    positions = next;
  }
  return positions.has(words.length);
}
export const displayPhrase = (source: string) =>
  parsePhrase(source)
    .map((slot) => slot[0])
    .join(" ");
