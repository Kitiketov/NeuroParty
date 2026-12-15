import { defaultSettings, type State } from "../../shared/types.js";
import { GameButton } from "./game-ui.js";
import { RoomOptionsPanel, type RoomOptions } from "./room-options.js";

function countLabel(n: number, labels: [string, string, string]) {
  return `${n} ${labels[n === 1 ? 0 : n < 5 ? 1 : 2]}`;
}

export function LobbyScreen({
  room,
  host,
  connected,
  busy,
  onSettings,
  onStart,
}: {
  room: State;
  host: boolean;
  connected: boolean;
  busy: boolean;
  onSettings: (value: RoomOptions) => void;
  onStart: () => void;
}) {
  const count = room.players.length;
  return (
    <section
      className="game-primary game-panel lobby-screen"
      aria-labelledby="lobby-title"
    >
      <div className="lobby-heading">
        <h1 id="lobby-title">Настройки игры</h1>
        <p>
          {host
            ? "Выбери правила для своей компании."
            : "Ведущий настраивает игру."}
        </p>
      </div>
      <RoomOptionsPanel
        value={{ ...defaultSettings, ...room.settings }}
        disabled={!host || !connected}
        onChange={onSettings}
      />
      <div className="game-lobby-footer">
        <div>
          <span>
            {countLabel(count, ["игрок", "игрока", "игроков"])}
            {room.settings.gameMode !== "phrases" &&
              ` · ${countLabel(count, ["раунд", "раунда", "раундов"])}`}
          </span>
          {host && count < 3 && (
            <p className="game-lobby-start-hint">
              Для старта нужно минимум 3 игрока.
            </p>
          )}
        </div>
        {host ? (
          <GameButton
            tone="primary"
            disabled={count < 3 || busy || !connected}
            onClick={onStart}
          >
            Начать игру
          </GameButton>
        ) : (
          <p>Ждём, когда ведущий начнёт игру…</p>
        )}
      </div>
    </section>
  );
}
