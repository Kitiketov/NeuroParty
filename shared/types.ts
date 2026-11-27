export const avatars = [
  "🐱",
  "🐸",
  "🐰",
  "👽",
  "🍅",
  "☁️",
  "🐥",
  "🌸",
] as const;
export const timers = [30, 60, 90, 120, 180] as const;
export type Settings = {
  writeSeconds: number;
  modifierMode: "individual" | "shared";
  gameMode?: "chaos" | "classic";
  chaosMax?: number;
};
export const defaultSettings = {
  writeSeconds: 120,
  modifierMode: "individual",
  gameMode: "chaos",
  chaosMax: 100,
} as const satisfies Settings;
export type ModifierId =
  "amnesia" | "hallucination" | "substitution" | "censorship" | "role_swap";
export type Modifier = {
  id: ModifierId;
  name: string;
  description: string;
  icon: string;
};
export type Phase =
  "LOBBY" | "WRITING" | "GENERATING" | "REVEAL" | "FINISHED" | "CLOSED";
export type RevealTurn = {
  id: string;
  author: string;
  avatarId: number;
  round: number;
  originalPrompt?: string;
  effectivePrompt?: string;
  modifier?: Modifier;
  modifierOutcome: string;
  status: string;
  reason?: string;
  imageId?: string;
  auto: boolean;
};
export type State = {
  closedReason?: "aborted" | "room_empty";
  code: string;
  name: string;
  phase: Phase;
  version: number;
  serverNow: number;
  selfId: string;
  hostId: string;
  demo: boolean;
  settings: Settings;
  players: {
    id: string;
    nickname: string;
    avatarId: number;
    connected: boolean;
    submitted: boolean;
  }[];
  matchId?: string;
  roundId?: string;
  roundNumber?: number;
  roundCount?: number;
  deadlineAt?: number;
  chaos?: { level: number; label: string };
  submittedCount: number;
  resolvedCount: number;
  ownTask?: {
    kind: "initial" | "describe" | "recovery";
    inputImageId?: string;
    modifier?: Modifier;
    submitted: boolean;
    ownSubmittedPrompt?: string;
  };
  reveal?: {
    chain: number;
    step: number;
    chains: { index: number; turns: RevealTurn[] }[];
  };
};
