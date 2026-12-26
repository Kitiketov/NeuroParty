import { GameButton, TextField } from "./game-ui.js";
import { phraseImageLimit } from "../../shared/types.js";
import type { GuessFeedback, PhraseGuess, State } from "../../shared/types.js";

const feedbackLabels: Record<GuessFeedback, string> = {
  hot: "Горячо",
  cold: "Холодно",
  exact: "Точно",
};

function GuessHistory({
  guesses,
  players,
  title = "История догадок",
}: {
  guesses?: PhraseGuess[];
  players: State["players"];
  title?: string;
}) {
  if (!guesses?.length) return null;
  return (
    <details className="phrase-guess-history">
      <summary>
        {title} ({guesses.length})
      </summary>
      <ol>
        {guesses.map(({ id, playerId, text, feedback }) => (
          <li key={id}>
            <strong>{players.find((p) => p.id === playerId)?.nickname}</strong>{" "}
            · «{text}» · {feedback ? feedbackLabels[feedback] : "Без оценки"}
          </li>
        ))}
      </ol>
    </details>
  );
}

export function PhraseScreen({
  state,
  seconds,
  connected,
  busy,
  host,
  act,
  imageSrc,
}: {
  state: State;
  seconds: number;
  connected: boolean;
  busy: boolean;
  host: boolean;
  act: (
    type: string,
    body?: Record<string, unknown>,
  ) => Promise<boolean | void>;
  imageSrc?: (id: string) => string;
}) {
  const phraseGame = state.phraseGame;
  if (!phraseGame) return null;
  const { stage, preparation, guesses = [] } = phraseGame;
  const author = state.selfId === phraseGame.speaker;
  const speaker = state.players.find((p) => p.id === phraseGame.speaker);
  const ownGuess = guesses.findLast((g) => g.playerId === state.selfId);
  const canAct = connected && !busy && seconds > 0;
  const turn = { matchId: state.matchId, roundId: state.roundId };
  const pictures = (ids: string[]) => (
    <div className="phrase-images">
      {ids.map((id) => (
        <img
          key={id}
          src={imageSrc?.(id) ?? "/api/images/" + id}
          alt="Иллюстрация к фразе"
        />
      ))}
    </div>
  );
  const form = (type: "submit" | "guess", buttonLabel: string) => (
    <form
      className="game-support-form"
      key={state.roundId}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!canAct) return;
        const input = e.currentTarget.elements.namedItem(
          "answer",
        ) as HTMLInputElement;
        if (await act(type, { ...turn, prompt: input.value })) input.value = "";
      }}
    >
      <TextField
        label={type === "submit" ? "Промпт для картинки" : "Ваша догадка"}
        required
        maxLength={300}
        name="answer"
        autoComplete="off"
      />
      <GameButton tone="primary" type="submit" disabled={!canAct}>
        {buttonLabel}
      </GameButton>
    </form>
  );
  return (
    <section
      className={
        imageSrc ? "phrase-panel" : "game-primary game-panel phrase-panel"
      }
    >
      <h1>
        {state.phase === "FINISHED"
          ? "Итоги игры"
          : stage === "prepare"
            ? "Подготовьте картинку"
            : "Раунд " + state.roundNumber + " из " + state.roundCount}
      </h1>
      {stage === "prepare" && preparation && (
        <>
          <p>
            Готово {preparation.ready} из {preparation.total} · {seconds} с
          </p>
          <p>Ваша фраза</p>
          <h2>{phraseGame.phrase}</h2>
          <p>
            Картинки {phraseGame.images.length} из {phraseImageLimit}
          </p>
          {pictures(phraseGame.images)}
          {preparation.done ? (
            <p role="status">Подготовка завершена. Ждём остальных игроков.</p>
          ) : phraseGame.pending ? (
            <p role="status">Картинка генерируется…</p>
          ) : state.phase === "WRITING" ? (
            <>
              <p>
                {preparation.failed
                  ? "Картинку не удалось создать. Попробуйте ещё раз."
                  : phraseGame.images.length
                    ? "Можно создать ещё одну картинку или закончить подготовку."
                    : "Добавьте к фразе детали сцены для картинки."}
              </p>
              {form(
                "submit",
                phraseGame.images.length
                  ? "Создать вторую картинку"
                  : "Создать картинку",
              )}
              {phraseGame.images.length > 0 && (
                <GameButton
                  disabled={!canAct}
                  onClick={() => void act("finishPhrasePrep", turn)}
                >
                  Готово
                </GameButton>
              )}
            </>
          ) : (
            <p role="status">
              Сбор промптов закончился. Ждём готовые картинки.
            </p>
          )}
        </>
      )}
      {stage === "guess" && state.phase === "WRITING" && (
        <>
          <p>Угадывание · {seconds} с</p>
          {author ? (
            <h2>{phraseGame.phrase}</h2>
          ) : (
            <h2>Угадайте фразу по картинке</h2>
          )}
          {pictures(phraseGame.images)}
          {author ? (
            <>
              <p>Оцените догадки игроков.</p>
              <div aria-live="polite">
                {!guesses.length && <p>Ждём первую догадку.</p>}
                {guesses
                  .filter((guess) => !guess.feedback)
                  .map((guess) => (
                    <article className="phrase-guess" key={guess.id}>
                      <p>
                        <strong>
                          {
                            state.players.find((p) => p.id === guess.playerId)
                              ?.nickname
                          }
                        </strong>{" "}
                        · {guess.text}
                      </p>
                      <div
                        className="phrase-feedback"
                        role="group"
                        aria-label={`Оценка догадки «${guess.text}»`}
                      >
                        {(["hot", "cold", "exact"] as const).map((feedback) => (
                          <GameButton
                            key={feedback}
                            tone={
                              feedback === "exact" ? "primary" : "secondary"
                            }
                            disabled={!canAct}
                            onClick={() =>
                              void act("gradeGuess", {
                                ...turn,
                                guessId: guess.id,
                                feedback,
                              })
                            }
                          >
                            {feedbackLabels[feedback]}
                          </GameButton>
                        ))}
                      </div>
                    </article>
                  ))}
              </div>
              <GuessHistory
                guesses={guesses.filter((guess) => guess.feedback)}
                players={state.players}
              />
            </>
          ) : (
            <>
              <p>Догадки оценивает {speaker?.nickname}.</p>
              {ownGuess && (
                <p className="phrase-guess" role="status">
                  «{ownGuess.text}» ·{" "}
                  {ownGuess.feedback
                    ? feedbackLabels[ownGuess.feedback]
                    : "Ждём оценки автора"}
                </p>
              )}
              {(!ownGuess || ownGuess.feedback) &&
                form("guess", "Отправить догадку")}
              <GuessHistory
                guesses={guesses.slice(0, -1)}
                players={state.players}
                title="Мои прошлые догадки"
              />
            </>
          )}
        </>
      )}
      {!stage && state.phase === "WRITING" && (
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
          {pictures(phraseGame.images)}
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
              : h.skipped
                ? "Картинка не готова"
                : "Время вышло"}
          </p>
          {pictures(h.images)}
          <GuessHistory guesses={h.guesses} players={state.players} />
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
