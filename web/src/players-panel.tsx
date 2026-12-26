import { useId, useState } from "react";
import type { State } from "../../shared/types.js";
import { AvatarEditor } from "./avatar-editor.js";
import {
  GameButton,
  GameIcon,
  PlayerAvatar,
  ProgressSegments,
} from "./game-ui.js";
import { RoomIcon } from "./room-icon.js";

type Player = State["players"][number];
type ShareKind = "code" | "link";

function PlayerRow({ player, room }: { player: Player; room: State }) {
  const self = player.id === room.selfId;
  const phraseStage = room.phraseGame?.stage;
  const explaining =
    phraseStage !== "prepare" &&
    room.phase === "WRITING" &&
    room.phraseGame?.speaker === player.id;
  const ready = !room.phraseGame && player.submitted;
  const role = explaining
    ? room.phraseGame?.pending
      ? "Создаёт картинку"
      : "Объясняет фразу"
    : player.bot
      ? "Демо-бот"
      : !player.connected
        ? "Не в сети"
        : player.id === room.hostId
          ? "Ведущий"
          : ready
            ? "Промпт принят"
            : room.phase !== "WRITING"
              ? "В игре"
              : phraseStage === "guess"
                ? "Угадывает"
                : "Пишет промпт";

  return (
    <li
      className="game-player-row"
      data-self={self}
      data-ready={ready}
      data-connected={player.connected || player.bot}
    >
      <PlayerAvatar player={player} />
      <span className="game-player-copy">
        <strong>
          {player.nickname}
          {self && " · ты"}
        </strong>
        <small>{role}</small>
      </span>
      {explaining ? (
        <RoomIcon name="picture" />
      ) : (
        ready && (
          <span className="game-player-check" aria-label="Готов">
            ✓
          </span>
        )
      )}
    </li>
  );
}

export function PlayersPanel({
  room,
  copied,
  onShare,
  onSaveAvatar,
  onAddBot,
  addBotDisabled,
}: {
  room: State;
  copied?: ShareKind;
  onShare: (kind: ShareKind) => void;
  onSaveAvatar: (image: string | null) => Promise<void>;
  onAddBot?: () => void;
  addBotDisabled: boolean;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const lobby = room.phase === "LOBBY";
  const showProgress =
    !room.phraseGame &&
    ["WRITING", "GENERATING", "REVEAL", "FINISHED"].includes(room.phase);
  return (
    <aside
      className={`game-players game-panel${lobby ? " game-players-lobby" : ""}`}
      aria-label="Комната и игроки"
    >
      {!lobby && (
        <button
          type="button"
          className="game-roster-summary"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(!expanded)}
        >
          <span className="game-avatar-stack" aria-hidden="true">
            {room.players.slice(0, 3).map((player) => (
              <PlayerAvatar key={player.id} player={player} />
            ))}
          </span>
          <span className="game-roster-summary-copy">
            <strong>Игроки</strong>
            <small>
              {showProgress
                ? `${room.submittedCount} из ${room.players.length} отправили`
                : `${room.players.length} в комнате`}
            </small>
          </span>
          <span aria-hidden="true" className="game-chevron" />
        </button>
      )}
      <div id={id} className="game-roster-body" data-expanded={expanded}>
        <div className="game-room-meta">
          <h2>{room.name}</h2>
          <button
            type="button"
            className="game-room-code"
            aria-label={
              copied === "code"
                ? "Код скопирован"
                : `Скопировать код комнаты ${room.code}`
            }
            onClick={() => onShare("code")}
          >
            {room.code}
            <GameIcon name={copied === "code" ? "accepted" : "copy"} />
          </button>
          {lobby && (
            <>
              <GameButton icon="link" onClick={() => onShare("link")}>
                {copied === "link" ? "Приглашение скопировано" : "Пригласить"}
              </GameButton>
              <details className="game-room-avatar">
                <summary>Изменить свой аватар</summary>
                <AvatarEditor onSave={onSaveAvatar} />
              </details>
            </>
          )}
        </div>
        <div className="game-roster-heading">
          <h3>Игроки</h3>
          <span>
            {room.players.length}
            {lobby && " / 8"}
          </span>
        </div>
        <ul className="game-player-list">
          {room.players.map((player) => (
            <PlayerRow key={player.id} player={player} room={room} />
          ))}
        </ul>
        {showProgress && (
          <ProgressSegments
            total={room.players.length}
            done={room.submittedCount}
            label="Отправили промпт"
            tone="ready"
          />
        )}
        {onAddBot && (
          <GameButton
            icon="addPlayer"
            disabled={addBotDisabled}
            onClick={onAddBot}
          >
            Добавить бота
          </GameButton>
        )}
      </div>
    </aside>
  );
}
