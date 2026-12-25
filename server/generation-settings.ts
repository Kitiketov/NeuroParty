import { z } from "zod";
import {
  generationModes,
  glasnaBase,
  providerKinds,
  type GlasnaCheck,
  type GenerationMode,
  type GenerationSettingsView,
  type GenerationStage,
  type ProviderProfile,
} from "../shared/generation.js";
import type { Config } from "./config.js";
import { GameError } from "./engine.js";
import type { Store } from "./store.js";

type Provider = ProviderProfile & { apiKey: string };
export type GenerationConfiguration = {
  revision: number;
  mode: GenerationMode;
  text: Provider[];
  image: Provider[];
};

const profile = z.object({
  id: z.string().regex(/^[a-zA-Z0-9-]{1,60}$/),
  name: z.string().trim().min(1).max(60),
  kind: z.enum(providerKinds),
  base: z.string().trim().max(512),
  model: z.string().trim().max(120),
  size: z.string().trim().max(32),
  timeoutMs: z.number().int().min(100).max(1_000_000),
  apiKey: z.string().trim().max(4096).optional(),
});
const change = z.object({
  revision: z.number().int().nonnegative(),
  mode: z.enum(generationModes),
  text: z.array(profile).max(8),
  image: z.array(profile).max(8),
});
const glasnaCheck = profile.pick({
  id: true,
  base: true,
  model: true,
  size: true,
  apiKey: true,
});
const balanceResult = z.object({
  balance_rub: z.number(),
  remaining_daily_rub: z.number().nullish(),
  remaining_monthly_rub: z.number().nullish(),
});
const quoteResult = z.object({
  estimated_cost_rub: z.number().nonnegative(),
  hold_rub: z.number().nonnegative(),
});

async function glasnaResponse<T>(
  path: string,
  key: string,
  schema: z.ZodType<T>,
  body?: object,
): Promise<T> {
  const response = await fetch(glasnaBase + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${key}`,
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  }).catch(() => {
    throw new GameError("Гласна не ответила. Повторите проверку позже.", 502);
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 401 || response.status === 403)
      throw new GameError(
        `Гласна отклонила ключ или доступ к запросу (${response.status}).`,
        400,
      );
    if (
      response.status === 400 ||
      response.status === 404 ||
      response.status === 422
    )
      throw new GameError(
        `Гласна отклонила параметры. Проверьте модель и размер (${response.status}).`,
        400,
      );
    if (response.status === 402)
      throw new GameError(
        "Гласна сообщила о недостатке средств на ключе.",
        400,
      );
    throw new GameError(
      `Проверка Гласны сейчас недоступна (${response.status}).`,
      502,
    );
  }
  const result = schema.safeParse(await response.json().catch(() => null));
  if (!result.success)
    throw new GameError("Гласна вернула неожиданный ответ на проверку.", 502);
  return result.data;
}

export class GenerationSettings {
  current: GenerationConfiguration;
  constructor(
    private store: Store,
    readonly config: Config,
  ) {
    const c = config;
    const defaults: GenerationConfiguration = {
      revision: 0,
      mode: "fallback",
      text: [
        {
          id: "env-text",
          kind: c.textProvider,
          name: c.demo ? "Заглушка" : c.textProvider,
          base: c.textBase,
          model: c.textModel,
          apiKey: c.demo ? "" : c.textKey,
          size: "",
          timeoutMs: c.textTimeout,
        },
      ],
      image: [
        {
          id: "env-image",
          kind: c.imageProvider,
          name: c.demo ? "Заглушка" : c.imageProvider,
          base: c.imageBase,
          model: c.imageModel,
          apiKey: c.demo ? "" : c.imageKey,
          size: c.imageSize,
          timeoutMs: c.imageTimeout,
        },
      ],
    };
    if (!c.demo && !c.textKey) defaults.text = [];
    if (!c.demo && !c.imageKey) defaults.image = [];
    this.current = store.loadGeneration(c.demo) ?? defaults;
  }
  view(): GenerationSettingsView {
    const { revision, mode, text, image } = this.current;
    const redact = ({ apiKey, ...entry }: Provider) => ({
      ...entry,
      hasKey: !!apiKey,
    });
    return {
      profile: this.config.demo ? "demo" : "live",
      revision,
      mode,
      text: text.map(redact),
      image: image.map(redact),
    };
  }
  async checkGlasna(input: unknown): Promise<GlasnaCheck> {
    const { id, apiKey, base, model, size } = glasnaCheck.parse(input);
    if (this.config.demo || base.replace(/\/$/, "") !== glasnaBase)
      throw new GameError(
        "Проверка доступна для картинок Гласны в профиле реальных провайдеров",
      );
    const previous = this.current.image.find((entry) => entry.id === id);
    const key =
      apiKey ||
      (previous?.base.replace(/\/$/, "") === glasnaBase ? previous.apiKey : "");
    if (!key || !model || !size)
      throw new GameError(
        "Укажите модель, размер изображения и API-ключ Гласны",
      );
    const [balance, quote] = await Promise.all([
      glasnaResponse("/balance", key, balanceResult),
      glasnaResponse("/images/quote", key, quoteResult, {
        model,
        size,
        endpoint: "generations",
        n: 1,
      }),
    ]);
    return {
      balanceRub: balance.balance_rub,
      estimatedCostRub: quote.estimated_cost_rub,
      holdRub: quote.hold_rub,
      fundsAvailable:
        Math.min(
          balance.balance_rub,
          balance.remaining_daily_rub ?? Infinity,
          balance.remaining_monthly_rub ?? Infinity,
        ) >= quote.hold_rub,
    };
  }
  update(input: unknown) {
    const data = change.parse(input);
    if (data.revision !== this.current.revision)
      throw new GameError("Настройки уже изменились. Обновите список.", 409);

    const prepare = (stage: GenerationStage) => {
      const entries = data[stage];
      if (new Set(entries.map(({ id }) => id)).size !== entries.length)
        throw new GameError(
          "Провайдеры в списке должны иметь разные идентификаторы",
        );
      return entries.map(({ apiKey, ...entry }): Provider => {
        const { kind } = entry;
        if (this.config.demo !== (kind === "mock"))
          throw new GameError(
            this.config.demo
              ? "В деморежиме доступны только заглушки"
              : "Заглушки доступны только в деморежиме",
          );
        if (
          (stage === "text" && kind === "tokvian") ||
          (stage === "image" && kind === "groq")
        )
          throw new GameError("Провайдер не поддерживает эту стадию");
        if (kind === "mock") return { ...entry, apiKey: "" };

        const url = z.url().safeParse(entry.base);
        const endpoint = url.success ? new URL(url.data) : undefined;
        if (
          !endpoint ||
          endpoint.protocol !== "https:" ||
          endpoint.username ||
          endpoint.password ||
          endpoint.search ||
          endpoint.hash
        )
          throw new GameError(
            "Укажите базовый HTTPS-адрес API без логина и параметров",
          );
        const base = endpoint.href.replace(/\/$/, "");
        const previous = this.current[stage].find((p) => p.id === entry.id);
        const key =
          apiKey ||
          (previous?.kind === kind && previous.base.replace(/\/$/, "") === base
            ? previous.apiKey
            : "");
        if (!key || !entry.model)
          throw new GameError("Укажите модель и API-ключ провайдера");
        if (stage === "image" && !entry.size)
          throw new GameError("Укажите размер изображения");
        return { ...entry, base, apiKey: key };
      });
    };
    const next = {
      revision: data.revision + 1,
      mode: data.mode,
      text: prepare("text"),
      image: prepare("image"),
    };
    if (next.mode === "auto" && !next.image.length)
      throw new GameError(
        "Добавьте провайдера изображений для автоматического режима",
      );
    this.store.saveGeneration(this.config.demo, next);
    this.current = next;
    return this.view();
  }
  canUseManual() {
    return this.current.mode !== "auto";
  }
  adapterConfig(stage: GenerationStage, provider: Provider): Config {
    const c = this.config;
    return stage === "text"
      ? {
          ...c,
          textProvider: provider.kind,
          textBase: provider.base,
          textModel: provider.model,
          textKey: provider.apiKey,
        }
      : {
          ...c,
          imageProvider: provider.kind,
          imageBase: provider.base,
          imageModel: provider.model,
          imageKey: provider.apiKey,
          imageSize: provider.size,
        };
  }
}
