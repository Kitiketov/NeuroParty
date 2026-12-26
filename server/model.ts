import type {
  ModifierId,
  Phase,
  PhraseGuess,
  Settings,
  Theme,
} from "../shared/types.js";
export type Player = {
  id: string;
  nickname: string;
  avatarId: number;
  avatarImage?: string;
  tokenHash: string;
  disconnectedAt: number;
  left?: boolean;
  bot?: boolean;
};
export type Turn = {
  id: string;
  chain: number;
  round: number;
  roundId: string;
  playerId: string;
  inputImageId?: string;
  outputImageId?: string;
  modifierId?: ModifierId;
  originalPrompt?: string;
  effectivePrompt?: string;
  modifierOutcome: "none" | "pending" | "applied" | "not_applied";
  status:
    "waiting" | "pending" | "success" | "fallback" | "skipped" | "rejected";
  stage: "text" | "image" | "manual" | "done";
  running?: boolean;
  attempts: number;
  nextAttemptAt?: number;
  stageDeadlineAt?: number;
  submittedAt?: number;
  auto: boolean;
  reason?: string;
  metadata?: Record<string, string>;
};
export type Match = {
  id: string;
  demo?: boolean;
  order: string[];
  phraseStage?: "prepare" | "guess";
  phraseRounds?: {
    phrase: string;
    ready?: boolean;
    winner?: string;
    skipped?: boolean;
    guesses?: PhraseGuess[];
    botAttempted?: boolean;
    botReadyAt?: number;
  }[];
  phrases?: Record<string, string>;
  settings: Settings;
  round: number;
  roundId: string;
  deadlineAt: number;
  generationDeadlineAt?: number;
  manualWindow?: boolean;
  turns: Turn[];
  revealChain: number;
  revealStep: number;
  sharedPrevious?: ModifierId;
  startedAt: number;
};
export type Room = {
  id: string;
  code: string;
  pausedAt?: number;
  theme?: Theme;
  phrasePool?: string[];
  name: string;
  hostId: string;
  phase: Phase;
  closedReason?: "aborted" | "room_empty";
  settings: Settings;
  players: Player[];
  match?: Match;
  version: number;
  createdAt: number;
  lastActivityAt: number;
  commands: string[];
};
export const terminal = (t: Turn) => !["waiting", "pending"].includes(t.status);
