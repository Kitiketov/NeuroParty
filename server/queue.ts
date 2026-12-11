import { randomUUID } from "node:crypto";
import { writeFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { AIError, type TextRewriter, type ImageGenerator } from "./ai.js";
import { intensity, roundChaos } from "./chaos.js";
import { Engine } from "./engine.js";
import { type Room, type Turn } from "./model.js";
function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new AIError("timeout"));
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    work
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}
export class JobQueue {
  active = new Map<string, { controller: AbortController; stage: string }>();
  lastRoom = { text: "", image: "" };
  stopping = false;
  constructor(
    public engine: Engine,
    public adapters: { text: TextRewriter; image: ImageGenerator },
  ) {}
  pump() {
    if (this.stopping) return;
    for (const [id, job] of this.active) {
      const valid = [...this.engine.rooms.values()].some(
        (r) =>
          r.phase !== "CLOSED" &&
          r.match?.turns.some(
            (t) => t.id === id && t.status === "pending" && t.running,
          ),
      );
      if (!valid) job.controller.abort();
    }
    for (const stage of ["text", "image"] as const) {
      const limit =
        stage === "text"
          ? this.engine.config.textConcurrency
          : this.engine.config.imageConcurrency;
      while (
        [...this.active.values()].filter((x) => x.stage === stage).length <
        limit
      ) {
        const rooms = [...this.engine.rooms.values()].filter(
          (r) =>
            r.pausedAt === undefined &&
            ["WRITING", "GENERATING"].includes(r.phase),
        );
        const index = rooms.findIndex((r) => r.id === this.lastRoom[stage]);
        const ordered = [
          ...rooms.slice(index + 1),
          ...rooms.slice(0, index + 1),
        ];
        let found: { r: Room; t: Turn } | undefined;
        for (const r of ordered) {
          const t = this.engine
            .current(r)
            .find(
              (t) =>
                t.status === "pending" &&
                t.stage === stage &&
                !t.running &&
                !this.active.has(t.id) &&
                (t.nextAttemptAt || 0) <= this.engine.now(),
            );
          if (t) {
            found = { r, t };
            break;
          }
        }
        if (!found) break;
        this.lastRoom[stage] = found.r.id;
        void this.run(found.r, found.t, stage);
      }
    }
  }
  async run(r: Room, t: Turn, stage: "text" | "image") {
    const c = this.engine.config,
      controller = new AbortController(),
      timeout = stage === "text" ? c.textTimeout : c.imageTimeout,
      matchId = r.match!.id;
    t.running = true;
    t.attempts++;
    t.stageDeadlineAt = this.engine.now() + timeout;
    this.active.set(t.id, { controller, stage });
    this.engine.save(r);
    const timer = setTimeout(() => controller.abort(), timeout);
    const signal = controller.signal;
    const valid = () =>
      !this.stopping &&
      !signal.aborted &&
      r.phase !== "CLOSED" &&
      r.match?.id === matchId &&
      t.status === "pending" &&
      t.stage === stage;
    try {
      if (stage === "text") {
        const text = await abortable(
          this.adapters.text.rewrite(
            {
              prompt: t.originalPrompt!,
              modifierId: t.modifierId!,
              intensity: intensity(
                roundChaos(r.match!.settings, r.match!.order.length, t.round),
              ),
            },
            signal,
          ),
          signal,
        );
        if (!valid()) return;
        t.effectivePrompt = text;
        t.modifierOutcome =
          text === t.originalPrompt ? "not_applied" : "applied";
        t.metadata = {
          ...t.metadata,
          textProvider: c.textProvider,
          textModel: c.textModel,
        };
        t.stage = "image";
        t.attempts = 0;
        t.nextAttemptAt = undefined;
      } else {
        const bytes = await abortable(
          this.adapters.image.generate(t.effectivePrompt!, signal),
          signal,
        );
        if (!valid()) return;
        const id = randomUUID(),
          temp = join(c.dataDir, "images", `${id}.tmp`),
          dest = join(c.dataDir, "images", `${id}.png`);
        await writeFile(temp, bytes, { flag: "wx" });
        if (!valid()) {
          await unlink(temp).catch(() => {});
          return;
        }
        await rename(temp, dest);
        if (!valid()) {
          await unlink(dest).catch(() => {});
          return;
        }
        t.outputImageId = id;
        t.status = "success";
        t.stage = "done";
        t.running = false;
        t.metadata = {
          ...t.metadata,
          imageProvider: c.imageProvider,
          imageModel: c.imageModel,
        };
        this.engine.store.saveImage(r, id);
      }
    } catch (error) {
      if (
        this.stopping ||
        r.match?.id !== matchId ||
        t.status !== "pending" ||
        r.phase === "CLOSED"
      )
        return;
      const e =
        error instanceof AIError
          ? error
          : new AIError(signal.aborted ? "timeout" : "unknown");
      if (e.kind === "rejected")
        this.engine.fallback(t, "content_rejected", true);
      else if (
        t.attempts < 2 &&
        (e.kind === "rate_limit" ||
          (stage === "text" && e.kind === "transient"))
      ) {
        t.nextAttemptAt =
          this.engine.now() +
          Math.max(500, e.retryAfterMs) +
          Math.floor(Math.random() * 300);
      } else if (stage === "text") {
        t.effectivePrompt = t.originalPrompt;
        t.modifierOutcome = "not_applied";
        t.reason = `text_${e.kind}`;
        t.stage = "image";
        t.attempts = 0;
        t.nextAttemptAt = undefined;
      } else this.engine.fallback(t, e.kind);
      console.info(
        JSON.stringify({
          event: "ai_error",
          roomId: r.id,
          matchId,
          turnId: t.id,
          stage,
          kind: e.kind,
          attempt: t.attempts,
        }),
      );
    } finally {
      clearTimeout(timer);
      this.active.delete(t.id);
      if (!this.stopping && r.match?.id === matchId) {
        if (t.status === "pending" && signal.aborted) {
          if (stage === "text") {
            t.effectivePrompt = t.originalPrompt;
            t.modifierOutcome = "not_applied";
            t.stage = "image";
            t.attempts = 0;
          } else this.engine.fallback(t, "timeout");
        }
        t.running = false;
        this.engine.advance(r);
        this.engine.save(r);
      }
      if (!this.stopping) queueMicrotask(() => this.pump());
    }
  }
  stop() {
    this.stopping = true;
    for (const job of this.active.values()) job.controller.abort();
  }
}
