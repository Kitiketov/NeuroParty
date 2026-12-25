import { randomUUID } from "node:crypto";
import { writeFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import {
  AIError,
  normalizeImage,
  providers,
  type TextRewriter,
  type ImageGenerator,
} from "./ai.js";
import { intensity, roundChaos } from "./chaos.js";
import { Engine, GameError } from "./engine.js";
import { type Room, type Turn } from "./model.js";
import type { GenerationSettings } from "./generation-settings.js";
import type {
  GenerationStage,
  ManualGeneration,
} from "../shared/generation.js";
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
  uploading = new Set<string>();
  constructor(
    public engine: Engine,
    public adapters: { text: TextRewriter; image: ImageGenerator },
    private generation?:
      GenerationSettings | ((room: Room) => GenerationSettings),
  ) {}
  private settingsFor(room: Room) {
    return typeof this.generation === "function"
      ? this.generation(room)
      : this.generation;
  }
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
  private async attempt<T>(
    r: Room,
    generation: GenerationSettings | undefined,
    stage: GenerationStage,
    signal: AbortSignal,
    call: (adapter: JobQueue["adapters"], signal: AbortSignal) => Promise<T>,
  ) {
    const config = generation?.config ?? this.engine.config;
    const settings = generation?.current;
    if (!settings?.revision) {
      const adapters =
        typeof this.generation === "function"
          ? providers(config)
          : this.adapters;
      return {
        value: await abortable(call(adapters, signal), signal),
        provider: stage === "text" ? config.textProvider : config.imageProvider,
        model: stage === "text" ? config.textModel : config.imageModel,
      };
    }

    const chain = settings[stage];
    let failure = new AIError("misconfigured");
    const deadline = this.engine.now() + config.generationMs;
    for (const [index, profile] of chain.entries()) {
      signal.throwIfAborted();
      const remaining =
        Math.min(deadline, r.match?.generationDeadlineAt ?? deadline) -
        this.engine.now();
      if (remaining <= 0) throw new AIError("timeout");
      const timeout = Math.min(
        profile.timeoutMs,
        Math.max(1, Math.floor(remaining / (chain.length - index))),
      );
      const attemptSignal = AbortSignal.any([
        signal,
        AbortSignal.timeout(timeout),
      ]);
      const adapters = providers(generation!.adapterConfig(stage, profile));
      try {
        const value = await abortable(
          call(adapters, attemptSignal),
          attemptSignal,
        );
        return { value, provider: profile.name, model: profile.model };
      } catch (error) {
        failure = error instanceof AIError ? error : new AIError("unknown");
        if (failure.kind === "rejected" || signal.aborted) throw failure;
      }
    }
    throw failure;
  }
  private async finishImage(
    r: Room,
    t: Turn,
    bytes: Buffer,
    valid: () => boolean,
    provider: string,
    model: string,
  ) {
    const id = randomUUID();
    const temp = join(this.engine.config.dataDir, "images", `${id}.tmp`);
    const dest = join(this.engine.config.dataDir, "images", `${id}.png`);
    let saved = false;
    try {
      await writeFile(temp, bytes, { flag: "wx" });
      if (!valid()) return false;
      await rename(temp, dest);
      if (!valid()) return false;
      const previous = {
        outputImageId: t.outputImageId,
        status: t.status,
        stage: t.stage,
        running: t.running,
        metadata: t.metadata,
      };
      t.outputImageId = id;
      t.status = "success";
      t.stage = "done";
      t.running = false;
      t.metadata = {
        ...t.metadata,
        imageProvider: provider,
        imageModel: model,
      };
      try {
        this.engine.store.saveImage(r, id);
      } catch (error) {
        Object.assign(t, previous);
        throw error;
      }
      saved = true;
      return true;
    } finally {
      if (!saved)
        await Promise.all(
          [temp, dest].map((path) => unlink(path).catch(() => {})),
        );
    }
  }
  manualTasks(): ManualGeneration[] {
    return [...this.engine.rooms.values()].flatMap((r) => {
      const match = r.match;
      if (!match || !["WRITING", "GENERATING"].includes(r.phase)) return [];
      return this.engine
        .current(r)
        .filter(
          (t) =>
            t.status === "pending" && t.stage === "manual" && t.effectivePrompt,
        )
        .map((t) => ({
          id: t.id,
          roomCode: r.code,
          roomName: r.name,
          round: t.round,
          chain: t.chain + 1,
          prompt: t.effectivePrompt!,
          serverNow: this.engine.now(),
          deadlineAt: match.generationDeadlineAt,
          paused: r.pausedAt !== undefined,
        }));
    });
  }
  private manualTurn(code: string, id: string) {
    const r = this.engine.get(code);
    const match = r.match;
    const t = this.engine.current(r).find((turn) => turn.id === id);
    const valid = () =>
      !!match &&
      r.match === match &&
      !!t &&
      t.status === "pending" &&
      t.stage === "manual" &&
      ["WRITING", "GENERATING"].includes(r.phase) &&
      (match.generationDeadlineAt === undefined ||
        (r.pausedAt ?? this.engine.now()) < match.generationDeadlineAt);
    if (!t || !valid())
      throw new GameError("Ручное задание уже завершено или истекло", 409);
    return { r, t, valid };
  }
  async uploadManual(code: string, id: string, raw: Buffer) {
    const { r, t, valid } = this.manualTurn(code, id);
    if (this.uploading.has(id))
      throw new GameError("Изображение уже загружается", 409);
    this.uploading.add(id);
    try {
      let bytes: Buffer;
      try {
        bytes = await normalizeImage(raw);
      } catch {
        throw new GameError(
          "Загрузите PNG, JPEG или WebP до 10 МБ и 4096 × 4096",
        );
      }
      if (
        !valid() ||
        !(await this.finishImage(r, t, bytes, valid, "manual", ""))
      )
        throw new GameError("Ручное задание уже завершено или истекло", 409);
      this.engine.advance(r);
      this.engine.save(r);
    } finally {
      this.uploading.delete(id);
    }
  }
  skipManual(code: string, id: string) {
    const { r, t } = this.manualTurn(code, id);
    this.engine.fallback(t, "manual_skipped");
    this.engine.advance(r);
    this.engine.save(r);
  }
  private failImage(r: Room, t: Turn, reason: string) {
    if (this.settingsFor(r)?.canUseManual()) this.engine.requestManual(t);
    else this.engine.fallback(t, reason);
  }
  async run(r: Room, t: Turn, stage: "text" | "image") {
    const generation = this.settingsFor(r);
    if (stage === "image" && generation?.current.mode === "manual") {
      this.engine.requestManual(t);
      this.engine.advance(r);
      this.engine.save(r);
      return;
    }
    const c = this.engine.config,
      controller = new AbortController(),
      custom = !!generation?.current.revision,
      timeout = stage === "text" ? c.textTimeout : c.imageTimeout,
      matchId = r.match!.id;
    t.running = true;
    t.attempts++;
    t.stageDeadlineAt = this.engine.now() + timeout;
    this.active.set(t.id, { controller, stage });
    this.engine.save(r);
    const timer = custom
      ? undefined
      : setTimeout(() => controller.abort(), timeout);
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
        const {
          value: text,
          provider,
          model,
        } = await this.attempt(
          r,
          generation,
          stage,
          signal,
          (adapter, attemptSignal) =>
            adapter.text.rewrite(
              {
                prompt: t.originalPrompt!,
                modifierId: t.modifierId!,
                intensity: intensity(
                  roundChaos(r.match!.settings, r.match!.order.length, t.round),
                ),
              },
              attemptSignal,
            ),
        );
        if (!valid()) return;
        t.effectivePrompt = text;
        t.modifierOutcome =
          text === t.originalPrompt ? "not_applied" : "applied";
        t.metadata = {
          ...t.metadata,
          textProvider: provider,
          textModel: model,
        };
        t.stage = "image";
        t.attempts = 0;
        t.nextAttemptAt = undefined;
      } else {
        const {
          value: bytes,
          provider,
          model,
        } = await this.attempt(
          r,
          generation,
          stage,
          signal,
          (adapter, attemptSignal) =>
            adapter.image.generate(t.effectivePrompt!, attemptSignal),
        );
        if (!valid()) return;
        await this.finishImage(r, t, bytes, valid, provider, model);
      }
    } catch (error) {
      if (
        this.stopping ||
        r.match?.id !== matchId ||
        t.status !== "pending" ||
        t.stage !== stage ||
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
        !custom &&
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
      } else this.failImage(r, t, e.kind);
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
        if (t.status === "pending" && t.stage === stage && signal.aborted) {
          if (stage === "text") {
            t.effectivePrompt = t.originalPrompt;
            t.modifierOutcome = "not_applied";
            t.stage = "image";
            t.attempts = 0;
          } else this.failImage(r, t, "timeout");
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
