export const themes = ["original", "ocean", "sunset", "mint"] as const;
export type Theme = (typeof themes)[number];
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
export const imagePromptLimit = 600;
export const phraseImageLimit = 2;
export type Settings = {
  writeSeconds: number;
  modifierMode: "individual" | "shared";
  gameMode?: "chaos" | "classic" | "phrases";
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
  avatarImage?: string;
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
export type GuessFeedback = number | "hot" | "cold" | "exact";
export type PhraseGuess = {
  id: string;
  playerId: string;
  text: string;
  feedback?: GuessFeedback;
};
export type State = {
  pausedAt?: number;
  theme?: Theme;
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
    avatarImage?: string;
    connected: boolean;
    bot?: boolean;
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
  phraseGame?: {
    stage?: "prepare" | "guess";
    speaker: string;
    phrase?: string;
    images: string[];
    pending: boolean;
    preparation?: {
      ready: number;
      total: number;
      failed: boolean;
      done: boolean;
    };
    guesses?: PhraseGuess[];
    history: {
      speaker: string;
      phrase: string;
      winner?: string;
      skipped?: boolean;
      images: string[];
      guesses?: PhraseGuess[];
    }[];
  };
  ownTask?: {
    phrase?: string;
    kind: "initial" | "describe" | "recovery";
    inputImageId?: string;
    modifier?: Modifier;
    submitted: boolean;
    ownSubmittedPrompt?: string;
  };
  reveal?: {
    chain: number;
    step: number;
    chains: { index: number; phrase?: string; turns: RevealTurn[] }[];
  };
};
