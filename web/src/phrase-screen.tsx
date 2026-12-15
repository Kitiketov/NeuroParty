import { GameButton, TextField } from "./game-ui.js";
import type { State } from "../../shared/types.js";

export function PhraseScreen({
  state,
  seconds,
  connected,
  busy,
  host,
  act,
}: {
  state: State;
  seconds: number;
  connected: boolean;
  busy: boolean;
  host: boolean;
  act: (type: string, body?: Record<string, unknown>) => Promise<void>;
}) {
  const phraseGame = state.phraseGame;
  if (!phraseGame) return null;
  return (
    <section className="game-primary game-panel phrase-panel">
      <h1>
        {state.phase === "FINISHED"
          ? "Итоги игры"
          : "Раунд " + state.roundNumber + " из " + state.roundCount}
      </h1>
      {state.phase === "WRITING" && (
        <>
          <p>
            Объясняет{" "}
            <strong>
              {state.players.find((p) => p.id === phraseGame.speaker)?.nickname}
            </strong>{" "}
            · {seconds} с
          </p>
          <p>Картинки: {phraseGame.images.length} / 4</p>
          {phraseGame.phrase && <h2>{phraseGame.phrase}</h2>}
          <div className="phrase-images">
            {phraseGame.images.map((id) => (
              <img
                key={id}
                src={"/api/images/" + id}
                alt="Подсказка объясняющего"
              />
            ))}
          </div>
          <form
            className="game-support-form"
            key={state.roundId}
            onSubmit={(e) => {
              e.preventDefault();
              const input = e.currentTarget.elements.namedItem(
                "answer",
              ) as HTMLInputElement;
              void act(
                state.selfId === phraseGame.speaker ? "submit" : "guess",
                {
                  matchId: state.matchId,
                  roundId: state.roundId,
                  prompt: input.value,
                },
              );
              input.value = "";
            }}
          >
            <TextField
              label={
                state.selfId === phraseGame.speaker
                  ? "Опишите картинку для остальных"
                  : "Ваша догадка"
              }
              required
              maxLength={300}
              name="answer"
              autoComplete="off"
            />
            <GameButton
              tone="primary"
              type="submit"
              disabled={
                !connected ||
                busy ||
                (state.selfId === phraseGame.speaker &&
                  (phraseGame.pending || phraseGame.images.length >= 4))
              }
            >
              {state.selfId === phraseGame.speaker
                ? phraseGame.pending
                  ? "Генерация…"
                  : "Создать картинку"
                : "Угадать"}
            </GameButton>
          </form>
        </>
      )}
      {phraseGame.history.map((h, i) => (
        <article className="phrase-history" key={i}>
          <h3>
            Раунд {i + 1} · {h.phrase}
          </h3>
          <p>
            {h.winner
              ? "Угадал игрок " +
                state.players.find((p) => p.id === h.winner)?.nickname
              : "Время вышло"}
          </p>
          <div className="phrase-images">
            {h.images.map((id) => (
              <img key={id} src={"/api/images/" + id} alt="Подсказка раунда" />
            ))}
          </div>
        </article>
      ))}
      {state.phase === "FINISHED" && host && (
        <GameButton tone="primary" onClick={() => void act("return")}>
          Вернуться в лобби
        </GameButton>
      )}
    </section>
  );
}
