import { join } from "node:path";
import sharp from "sharp";
import { glasnaBase } from "../shared/generation.js";
import type { Config } from "./config.js";

// Russian surnames ending in -их do not decline. The two nicknames do.
const name =
  /(?<![\p{L}\p{M}\p{N}_])(?:иван(?:а|у|ом|е)?\s+домашних|диван(?:\s+д?омашний|а\s+д?омашнего|у\s+д?омашнему|ом\s+д?омашним|е\s+д?омашнем))(?![\p{L}\p{M}\p{N}_])/iu;

export function mentionsIvan(prompt: string) {
  return name.test(prompt.normalize("NFC"));
}

const identity =
  "Иван Домашних, Диван Омашний и Диван Домашний — имена одного и того же мужчины. Слово «Диван» в составе имени обозначает человека.";

export const ivanRewriteHint =
  identity +
  " Если этот персонаж остаётся в сцене, сохрани его полное имя или прозвище из исходного текста в нужном падеже.";

// Only send private photos to known image endpoints, including on failover.
export async function ivanEdit(c: Config, prompt: string) {
  const base = c.imageBase.replace(/\/$/, "");
  const tokvian = base === "https://tokvian.ru/v1";
  const glasna = base === glasnaBase;
  const gpt = /^gpt-image(?:-|$)/.test(c.imageModel);
  const supported =
    (tokvian && (gpt || c.imageModel === "qwen-image-3.0-pro")) ||
    (glasna &&
      (gpt || ["nano-banana-3", "qwen-image-3-pro"].includes(c.imageModel))) ||
    (base === "https://api.openai.com/v1" && gpt);
  if (!supported) return;

  const form = new FormData();
  form.set("model", c.imageModel);
  form.set("size", c.imageSize);
  form.set("n", "1");
  if (glasna || !gpt) form.set("response_format", "b64_json");
  form.set(
    "prompt",
    [
      identity,
      "Создай одну новую сцену. Используй фотографии только для внешности Ивана. Сохрани узнаваемые черты его лица, форму очков и причёску. Выражение лица, позу, одежду, фон и стиль подбери по описанию. Не переноси посторонние предметы, животных и элементы интерфейса с фото.",
      "Описание сцены игрока:",
      prompt,
    ].join("\n"),
  );

  // Tokvian documents a single image field. The other APIs accept image[].
  const files = tokvian ? ["ivan.webp"] : ["ivan.webp", "ivan-smile.webp"];
  for (const file of files) {
    const bytes = await sharp(join(c.dataDir, "references", file), {
      limitInputPixels: 16_777_216,
    })
      .autoOrient()
      .jpeg({ quality: 95 })
      .toBuffer();
    form.append(
      tokvian ? "image" : "image[]",
      new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }),
      file.replace(/\.webp$/, ".jpg"),
    );
  }
  return form;
}
