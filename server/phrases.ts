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

const lookalikes: Record<string, string> = {
  а: "a",
  в: "b",
  е: "e",
  ё: "e",
  к: "k",
  м: "m",
  н: "h",
  о: "o",
  р: "p",
  с: "c",
  т: "t",
  у: "y",
  х: "x",
  і: "i",
  "0": "o",
  "3": "з",
  "4": "ч",
  "6": "б",
};
const compactPrompt = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "")
    .replace(/[авеёкмнорстухі0346]/gu, (char) => lookalikes[char]);

const promptFraming = new Set([
  "нарисуй",
  "изобрази",
  "сгенерируй",
  "создай",
  "пожалуйста",
  "картинка",
  "картинку",
  "изображение",
  "фото",
]);

function oneEditApart(left: string, right: string) {
  if (Math.abs(left.length - right.length) > 1) return false;
  const firstDifference = left
    .split("")
    .findIndex((char, index) => char !== right[index]);
  if (firstDifference < 0) return true;
  const suffix = (value: string, skip: number) =>
    value.slice(firstDifference + skip);
  return (
    suffix(left, left.length >= right.length ? 1 : 0) ===
    suffix(right, right.length >= left.length ? 1 : 0)
  );
}

export function repeatsPhrase(source: string, prompt: string) {
  const slots = parsePhrase(source).map((slot) => slot.map(compactPrompt));
  const raw = compactPrompt(prompt);
  const words =
    prompt
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const first = words.findIndex((word) => !promptFraming.has(word));
  const last = words.findLastIndex((word) => !promptFraming.has(word));
  const withoutFraming = compactPrompt(words.slice(first, last + 1).join(" "));
  const canonical = slots.map((slot) => slot[0]).join("");
  for (const candidate of new Set([raw, withoutFraming])) {
    if (canonical.length >= 8 && oneEditApart(canonical, candidate))
      return true;
    let positions = new Set([0]);
    for (const variants of slots) {
      const next = new Set<number>();
      for (const start of positions)
        for (const option of variants)
          if (candidate.startsWith(option, start))
            next.add(start + option.length);
      positions = next;
    }
    if (positions.has(candidate.length)) return true;
  }
  return false;
}
