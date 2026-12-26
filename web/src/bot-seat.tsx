import { GameButton, GameNotice, TextField } from "./game-ui.js";
import { useEffect, useState } from "react";
import { imagePromptLimit, type State } from "../../shared/types.js";
import { commandId } from "./command-id.js";
import { PhraseScreen } from "./phrase-screen.js";

export function BotSeat({
  api,
  room,
  id,
  close,
}: {
  api: (path: string, body?: unknown) => Promise<any>;
  room: string;
  id: string;
  close: () => void;
}) {
  const path = "/admin/" + room + "/bots/" + id;
  const [view, setView] = useState<State>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const accept = (s: State) =>
    setView((old) => (old && old.version > s.version ? old : s));
  useEffect(() => {
    let active = true,
      inFlight = false;
    const update = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const s = await api(path + "/view", {});
        if (active) accept(s);
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        inFlight = false;
      }
    };
    void update();
    const timer = setInterval(update, 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [path, api]);
  const game = view?.phraseGame,
    task = view?.ownTask,
    guess = game && game.speaker !== id;
  const images =
    game?.images || (task?.inputImageId ? [task.inputImageId] : []);
  const play = async (type: string, body: Record<string, unknown> = {}) => {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      accept(
        await api(path + "/play", { type, commandId: commandId(), ...body }),
      );
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const seconds = Math.max(
    0,
    Math.ceil(((view?.deadlineAt || 0) - (view?.serverNow || 0)) / 1000),
  );
  return (
    <section className="game-panel bot-seat">
      <GameButton onClick={close}>Закончить управление ботом</GameButton>
      <h3>
        {view?.players.find((p) => p.id === id)?.nickname ||
          "Подключение к боту…"}
      </h3>
      {error && <GameNotice alert>{error}</GameNotice>}
      {view && (
        <>
          {view.phase === "LOBBY" ? (
            <p>Бот ждёт начала игры.</p>
          ) : view.pausedAt !== undefined ? (
            <p>Игра на паузе.</p>
          ) : game?.stage ? (
            <PhraseScreen
              state={view}
              seconds={seconds}
              connected
              busy={busy}
              host={false}
              act={play}
              imageSrc={(img) => "/api" + path + "/image/" + img}
            />
          ) : view.phase !== "WRITING" ? (
            <p>Сейчас ход не требуется.</p>
          ) : (
            <>
              <p>
                Раунд {view.roundNumber} из {view.roundCount} · {seconds} с
              </p>
              {game?.phrase && <h4>Фраза: {game.phrase}</h4>}
              {task?.modifier && (
                <p>
                  {task.modifier.name} · {task.modifier.description}
                </p>
              )}
              <div className="phrase-images">
                {images.map((img) => (
                  <img
                    key={img}
                    src={"/api" + path + "/image/" + img}
                    alt="Картинка текущего раунда"
                  />
                ))}
              </div>
              {task?.submitted ? (
                <p>Промпт принят: {task.ownSubmittedPrompt}</p>
              ) : (
                <form
                  className="game-support-form"
                  key={view.roundId}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (busy) return;
                    const input = e.currentTarget.elements.namedItem(
                      "prompt",
                    ) as HTMLInputElement;
                    if (
                      await play(guess ? "guess" : "submit", {
                        matchId: view.matchId,
                        roundId: view.roundId,
                        prompt: input.value,
                      })
                    )
                      input.value = "";
                  }}
                >
                  <TextField
                    label={
                      guess
                        ? "Догадка бота"
                        : task?.inputImageId
                          ? "Опишите картинку"
                          : "Промпт бота"
                    }
                    required
                    name="prompt"
                    maxLength={game ? 300 : undefined}
                    onChange={
                      game
                        ? undefined
                        : ({ currentTarget }) => {
                            const characters = [...currentTarget.value];
                            if (characters.length > imagePromptLimit)
                              currentTarget.value = characters
                                .slice(0, imagePromptLimit)
                                .join("");
                          }
                    }
                  />
                  <GameButton
                    tone="primary"
                    type="submit"
                    disabled={
                      busy ||
                      (!!game && !guess && (game.pending || images.length >= 4))
                    }
                  >
                    {guess ? "Угадать" : "Отправить промпт"}
                  </GameButton>
                </form>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
