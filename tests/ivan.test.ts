import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, expect, it, vi } from "vitest";
import { OpenAIImage, OpenAIText } from "../server/ai.js";
import { mentionsIvan } from "../server/ivan.js";
import { glasnaBase } from "../shared/generation.js";
import { config } from "./helpers.js";

afterEach(() => vi.unstubAllGlobals());

it.each([
  "Иван Домашних",
  "«Диван Омашний»",
  "ДИВАН  ДОМАШНИЙ!",
  "с Иваном Домашних",
  "Вижу Дивана Омашнего.",
  "Привет Дивану Домашнему",
  "о Диване Омашнем",
  "с Диваном\u00a0Домашним",
])("Распознаёт имя в тексте «%s»", (prompt) => {
  expect(mentionsIvan(prompt)).toBe(true);
});

it.each([
  "Иван на диване",
  "Домашний диван",
  "Иван Домашнихов",
  "супердиван домашний",
  "диван домашнего производства",
  "диван домашним питомцам",
])("Не запрашивает референс для «%s»", (prompt) => {
  expect(mentionsIvan(prompt)).toBe(false);
});

it.each([
  ["https://tokvian.ru/v1", "qwen-image-3.0-pro", "image", 1],
  [glasnaBase, "nano-banana-3", "image[]", 2],
  [glasnaBase, "qwen-image-3-pro", "image[]", 2],
  ["https://api.openai.com/v1", "gpt-image-2", "image[]", 2],
] as const)(
  "Передаёт портреты в %s (%s)",
  async (base, model, field, count) => {
    const c = { ...config(), imageModel: model, imageBase: base + "/" };
    const dir = join(c.dataDir, "references");
    try {
      await mkdir(dir);
      const pixel = sharp({
        create: { width: 4, height: 4, channels: 3, background: "blue" },
      });
      await pixel.webp().toFile(join(dir, "ivan.webp"));
      await pixel.webp().toFile(join(dir, "ivan-smile.webp"));
      const b64_json = (await pixel.png().toBuffer()).toString("base64");
      const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
        Response.json({ data: [{ b64_json }] }),
      );
      vi.stubGlobal("fetch", fetcher);
      const prompt = "Диван Омашний играет на гитаре";
      await new OpenAIImage(c).generate(prompt, new AbortController().signal);
      expect(fetcher).toHaveBeenCalledTimes(1);
      const [url, init] = fetcher.mock.calls[0];
      expect(url).toBe(base + "/images/edits");
      const req = new Request(url, init);
      expect(req.headers.get("content-type")).toContain(
        "multipart/form-data; boundary=",
      );
      const body = await req.formData();
      expect(body.get("model")).toBe(model);
      expect(body.get("prompt")).toContain(prompt);
      expect(body.get("prompt")).toContain("Иван Домашних");
      expect(body.get("response_format")).toBe(
        model === "gpt-image-2" ? null : "b64_json",
      );
      const files = body.getAll(field);
      expect(files).toHaveLength(count);
      for (const file of files) {
        expect(file).toBeInstanceOf(File);
        expect((file as File).type).toBe("image/jpeg");
        expect((file as File).size).toBeGreaterThan(0);
      }
      const unknown = new OpenAIImage({
        ...c,
        imageBase: "https://unknown.example/v1",
      });
      await expect(
        unknown.generate(prompt, new AbortController().signal),
      ).rejects.toMatchObject({ kind: "misconfigured" });
      await rm(dir, { recursive: true });
      await expect(
        new OpenAIImage(c).generate(prompt, new AbortController().signal),
      ).rejects.toMatchObject({ kind: "misconfigured" });
      expect(fetcher).toHaveBeenCalledTimes(1);
    } finally {
      await rm(c.dataDir, { recursive: true, force: true });
    }
  },
);

it("Текстовая модель получает пояснение без фото и не может сама включить отправку снимков", async () => {
  const c = config();
  const prompt = "Диван Домашний летит на Луну";
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({
      choices: [{ message: { content: JSON.stringify({ prompt }) } }],
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  try {
    const text = new OpenAIText(c);
    const rewrite = (input: string) =>
      text.rewrite(
        { prompt: input, modifierId: "hallucination", intensity: "light" },
        new AbortController().signal,
      );
    expect(await rewrite(prompt)).toBe(prompt);
    expect(await rewrite("Кот")).toBe("Кот");
    const [withName, withoutName] = fetcher.mock.calls.map(
      ([, options]) => JSON.parse(String(options.body)).messages,
    );
    expect(withName[0].content).toContain("Иван Домашних");
    expect(withName[1].content).toBe(prompt);
    expect(withoutName[0].content).not.toContain("Иван Домашних");
  } finally {
    await rm(c.dataDir, { recursive: true, force: true });
  }
});
