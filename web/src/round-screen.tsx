import type { ReactNode } from "react";
import { imagePromptLimit, type State } from "../../shared/types.js";
import { GenerationGalaxy } from "./generation-galaxy.js";
import { GameIcon, IconButton, ProgressSegments, RobotArt } from "./game-ui.js";

type RoundScreenProps = {
  room: State;
  seconds: number;
  draft: string;
  submitting: boolean;
  connected: boolean;
  retry: boolean;
  onDraftChange: (draft: string) => void;
  onSubmit: () => void;
};

function RoundStatus({
  room,
  seconds,
}: Pick<RoundScreenProps, "room" | "seconds">) {
  const generating = room.phase === "GENERATING";
  const time = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <div className="game-round-status">
      <strong>
        Раунд {room.roundNumber} из {room.roundCount}
      </strong>
      <span
        className="game-timer"
        data-urgent={!generating && seconds > 0 && seconds <= 15}
      >
        <GameIcon name={generating ? "magic" : "clock"} />
        {generating ? (
          <span>Генерация</span>
        ) : (
          <time aria-label={`Осталось ${seconds} секунд`}>{time}</time>
        )}
      </span>
    </div>
  );
}

function ChaosMeter({ chaos }: { chaos: NonNullable<State["chaos"]> }) {
  return (
    <div className="game-chaos-meter">
      <GameIcon name="flame" />
      <div className="game-chaos-values">
        <div>
          <strong>Нейрохаос</strong>
          <b>{chaos.level}%</b>
        </div>
        <progress
          value={chaos.level}
          max={100}
          aria-label={`Нейрохаос · ${chaos.label}`}
        />
      </div>
    </div>
  );
}

function ModifierPanel({ room }: { room: State }) {
  const modifier = room.ownTask?.modifier;
  return (
    <aside className="game-modifier game-panel" aria-label="Модификатор">
      <span className="game-modifier-icon">
        <GameIcon name={modifier ? "wand" : "magic"} />
      </span>
      <div className="game-modifier-content">
        <span>
          {room.settings.modifierMode === "shared"
            ? "Общий модификатор"
            : "Твой модификатор"}
        </span>
        <h2>{modifier?.name ?? "Без модификатора"}</h2>
        <p>{modifier?.description ?? "Нейросеть следует твоему промпту."}</p>
        <small>Эффект увидишь в финале</small>
      </div>
    </aside>
  );
}

export function ImageStage({
  imageId,
  alt,
  variant = "round",
  children,
}: {
  imageId?: string;
  alt?: string;
  variant?: "round" | "reveal" | "comparison" | "initial" | "generation";
  children?: ReactNode;
}) {
  return (
    <div className={`game-image-stage game-image-stage-${variant}`}>
      {imageId && <img src={`/api/images/${imageId}`} alt={alt ?? ""} />}
      {children}
    </div>
  );
}

function RoundScene({ room }: { room: State }) {
  const waiting = room.phase === "GENERATING";
  const imageId = waiting ? undefined : room.ownTask?.inputImageId;
  return (
    <ImageStage
      variant={waiting ? "generation" : imageId ? "round" : "initial"}
      imageId={imageId}
      alt="Картинка для твоего описания"
    >
      <GenerationGalaxy
        key={room.matchId}
        waiting={waiting}
        round={room.roundNumber}
        imageId={imageId}
      />
      {waiting ? (
        <ProgressSegments
          total={room.players.length}
          done={room.resolvedCount}
          label="Готово картинок"
          announcement
        />
      ) : (
        !imageId && <RobotArt />
      )}
    </ImageStage>
  );
}

function PromptEditor({
  value,
  accepted,
  submitting,
  disabled,
  retry,
  onChange,
  onSubmit,
}: {
  value: string;
  accepted: boolean;
  submitting: boolean;
  disabled: boolean;
  retry: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const length = [...value].length;
  const label = accepted
    ? "Промпт принят"
    : submitting
      ? "Отправляем…"
      : retry
        ? "Отправить снова"
        : "Отправить промпт";
  const blocked = accepted || submitting || disabled || !value.trim();
  return (
    <form
      className="game-prompt"
      data-accepted={accepted}
      data-error={retry}
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked) onSubmit();
      }}
    >
      <label className="sr-only" htmlFor="round-prompt">
        Твой промпт
      </label>
      <textarea
        id="round-prompt"
        placeholder="Напиши свой промпт…"
        value={value}
        readOnly={accepted || submitting}
        aria-describedby="round-prompt-count"
        onChange={(event) =>
          onChange([...event.target.value].slice(0, imagePromptLimit).join(""))
        }
      />
      <div className="game-prompt-actions">
        <span id="round-prompt-count" data-limit={length === imagePromptLimit}>
          {length} / {imagePromptLimit}
        </span>
        <IconButton
          className="game-send"
          type="submit"
          disabled={blocked}
          label={label}
          icon={accepted ? "accepted" : blocked ? "sendMuted" : "send"}
        />
      </div>
    </form>
  );
}

function roundCopy(room: State) {
  if (room.phase === "GENERATING")
    return ["Нейронка колдует…", "Следующий раунд начнётся автоматически."];
  if (room.ownTask?.submitted)
    return ["Промпт принят!", "Ждём, пока остальные игроки отправят промпты."];
  if (room.ownTask?.kind === "describe")
    return [
      "Опиши картинку",
      "Что здесь происходит? Опиши сцену для нейросети.",
    ];
  if (room.ownTask?.kind === "recovery")
    return [
      "Начни новую идею",
      "Предыдущая картинка не появилась. Помоги цепочке продолжиться.",
    ];
  return ["Придумай что-нибудь!", "Опиши любую сцену, которую хочешь увидеть."];
}

export function RoundScreen({
  room,
  seconds,
  draft,
  submitting,
  connected,
  retry,
  onDraftChange,
  onSubmit,
}: RoundScreenProps) {
  const showChaos =
    room.settings.gameMode !== "classic" &&
    room.settings.gameMode !== "phrases";
  const [title, subtitle] = roundCopy(room);
  const accepted = Boolean(room.ownTask?.submitted);
  return (
    <div
      className="game-primary round-screen"
      data-chaos={showChaos}
      data-generating={room.phase === "GENERATING"}
    >
      <section
        className="game-round-content game-panel"
        aria-labelledby="round-title"
      >
        <RoundStatus room={room} seconds={seconds} />
        {showChaos && room.chaos && <ChaosMeter chaos={room.chaos} />}
        <div className="game-round-heading">
          <h1 id="round-title">{title}</h1>
          <p>{subtitle}</p>
        </div>
        <RoundScene room={room} />
        {room.phase === "WRITING" && (
          <PromptEditor
            value={accepted ? (room.ownTask?.ownSubmittedPrompt ?? "") : draft}
            accepted={accepted}
            submitting={submitting}
            disabled={!connected || seconds === 0}
            retry={retry}
            onChange={onDraftChange}
            onSubmit={onSubmit}
          />
        )}
      </section>
      {showChaos && <ModifierPanel room={room} />}
    </div>
  );
}
