export const generationModes = ["fallback", "manual", "auto"] as const;
export type GenerationMode = (typeof generationModes)[number];
export const providerKinds = ["mock", "openai", "tokvian", "groq"] as const;
export type ProviderKind = (typeof providerKinds)[number];
export type GenerationStage = "text" | "image";
export const glasnaBase = "https://business.glasna.ru/v1";
export type GlasnaCheck = {
  balanceRub: number;
  estimatedCostRub: number;
  holdRub: number;
  fundsAvailable: boolean;
};
export type ProviderProfile = {
  id: string;
  name: string;
  kind: ProviderKind;
  base: string;
  model: string;
  size: string;
  timeoutMs: number;
};
export type ProviderView = ProviderProfile & { hasKey: boolean };
export type GenerationSettingsView = {
  profile: "demo" | "live";
  revision: number;
  mode: GenerationMode;
  text: ProviderView[];
  image: ProviderView[];
};
export type ManualGeneration = {
  id: string;
  roomCode: string;
  roomName: string;
  round: number;
  chain: number;
  prompt: string;
  serverNow: number;
  deadlineAt?: number;
  paused: boolean;
};
