// Deployment CLI. Read only from stdin, never through an HTTP endpoint.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import sharp from "sharp";

const file = process.argv[2];
if (!["ivan.webp", "ivan-smile.webp"].includes(file))
  throw new Error("Unexpected reference filename");

const bytes = await buffer(process.stdin);
const image = sharp(bytes, { limitInputPixels: 16_777_216 });
if ((await image.metadata()).format !== "webp")
  throw new Error("Expected WebP");
await image.jpeg().toBuffer();

const dir = join(process.env.DATA_DIR || "data", "references");
await mkdir(dir, { recursive: true, mode: 0o700 });
const path = join(dir, file);
await writeFile(path + ".tmp", bytes, { mode: 0o600 });
await rename(path + ".tmp", path);
if (!(await readFile(path)).equals(bytes))
  throw new Error("Reference verification failed");
console.log("Installed and verified " + file);
