import { readConfig } from "../server/config.js";
import { providers } from "../server/ai.js";
import { writeFile, mkdir } from "node:fs/promises";
const c = readConfig();
if (
  !process.argv.includes("--real") ||
  c.demo ||
  c.textProvider === "mock" ||
  c.imageProvider === "mock"
)
  throw new Error(
    "Explicit --real and configured real providers required. This makes one paid image request and one text request.",
  );
const ai = providers(c),
  start = Date.now();
const prompt = await ai.text.rewrite(
  {
    prompt: "Рыжий кот в белом скафандре на Луне",
    modifierId: "hallucination",
    intensity: "light",
  },
  AbortSignal.timeout(c.textTimeout),
);
const bytes = await ai.image.generate(
  prompt,
  AbortSignal.timeout(c.imageTimeout),
);
await mkdir("output", { recursive: true });
await writeFile("output/smoke-ai.png", bytes);
console.log(
  `AI smoke passed in ${Date.now() - start} ms. Image: output/smoke-ai.png`,
);
