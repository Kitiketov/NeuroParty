import "dotenv/config";
import { resolve } from "node:path";
const number = (key: string, fallback: number, min = 1, max = 1_000_000) => {
  const n = Number(process.env[key] || fallback);
  if (!Number.isInteger(n) || n < min || n > max)
    throw new Error(`Invalid ${key}`);
  return n;
};
export function readConfig() {
  const demo = process.env.DEMO_MODE === "true";
  const imageProvider = process.env.IMAGE_PROVIDER || "mock",
    textProvider = process.env.TEXT_PROVIDER || "mock";
  if (
    !["mock", "tokvian", "openai"].includes(imageProvider) ||
    !["mock", "openai", "groq"].includes(textProvider)
  )
    throw new Error("Unknown AI provider");
  if (!demo && (imageProvider === "mock" || textProvider === "mock"))
    throw new Error("Mock adapters require explicit DEMO_MODE=true");
  if (demo && (imageProvider !== "mock" || textProvider !== "mock"))
    throw new Error(
      "DEMO_MODE=true requires both providers=mock; set DEMO_MODE=false for paid AI",
    );
  const imageKey =
      process.env.IMAGE_API_KEY || process.env.TOKVIAN_API_KEY || "",
    textKey = process.env.TEXT_API_KEY || process.env.GROQ_API_KEY || "";
  const textModel = process.env.TEXT_MODEL || "openai/gpt-oss-120b";
  if (imageProvider !== "mock" && !imageKey)
    throw new Error("Set TOKVIAN_API_KEY or IMAGE_API_KEY");
  if (textProvider !== "mock" && (!textKey || !textModel))
    throw new Error("Set GROQ_API_KEY (or TEXT_API_KEY) and TEXT_MODEL");
  const origin = process.env.PUBLIC_ORIGIN || "http://localhost:3000";
  new URL(origin);
  const imageBase = process.env.IMAGE_BASE_URL || "https://tokvian.ru/v1",
    textBase = process.env.TEXT_BASE_URL || "https://api.groq.com/openai/v1";
  for (const url of [imageBase, textBase])
    if (new URL(url).protocol !== "https:")
      throw new Error("AI endpoints must use HTTPS");
  return {
    demo,
    imageProvider,
    textProvider,
    imageKey,
    textKey,
    textModel,
    imageBase,
    textBase,
    imageModel: process.env.IMAGE_MODEL || "qwen-image-3.0-pro",
    imageSize: process.env.IMAGE_SIZE || "1024x1024",
    imageTimeout: number("IMAGE_TIMEOUT_MS", 180000),
    textTimeout: number("TEXT_TIMEOUT_MS", 15000),
    imageConcurrency: number("IMAGE_CONCURRENCY", 4, 1, 16),
    textConcurrency: number("TEXT_CONCURRENCY", 4, 1, 16),
    generationMs: number("ROUND_GENERATION_MAX_SECONDS", 180) * 1000,
    retentionMs: number("RETENTION_HOURS", 48) * 3600000,
    emptyRoomMs: number("EMPTY_ROOM_TIMEOUT_MINUTES", 10) * 60_000,
    dataDir: resolve(process.env.DATA_DIR || "data"),
    port: number("PORT", 3000, 1, 65535),
    origin,
    cookieSecure: process.env.COOKIE_SECURE === "true",
    createSecret: process.env.CREATE_ROOM_SECRET || "",
  };
}
export type Config = ReturnType<typeof readConfig>;
