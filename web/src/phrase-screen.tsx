import { useId, useState } from "react";
import { GameButton, TextField } from "./game-ui.js";
import { phraseImageLimit } from "../../shared/types.js";
import type { GuessFeedback, PhraseGuess, State } from "../../shared/types.js";

const feedbackLabels = {
  hot: "Горячо",
  cold: "Холодно",
  exact: "Точно",
} as const;

function feedbackText(feedback: GuessFeedback | undefined) {
  if (typeof feedback === "number") return `${feedback} из 100`;
  return feedback === undefined ? "Без оценки" : feedbackLabels[feedback];
}

function GuessList({
  guesses,
  players,
}: {
  guesses: PhraseGuess[];
  players: State["players"];
}) {
  return (
    <ul className="phrase-guess-list">
      {guesses.map(({ id, playerId, text, feedback }) => (
        <li key={id}>
          <span>
            <strong>{players.find((p) => p.id === playerId)?.nickname}</strong>{" "}
            · «{text}»
          </span>
          <strong className="phrase-guess-score">
            {feedbackText(feedback)}
          </strong>
        </li>
      ))}
    </ul>
  );
}

function GuessHistory({
  guesses,
  players,
}: {
  guesses?: PhraseGuess[];
  players: State["players"];
}) {
  if (!guesses?.length) return null;
  return (
    <details className="phrase-guess-history">
      <summary>История догадок ({guesses.length})</summary>
      <GuessList guesses={guesses} players={players} />
    </details>
  );
}

function GuessRating({
  guess,
  nickname,
  disabled,
  onRate,
}: {
  guess: PhraseGuess;
  nickname?: string;
  disabled: boolean;
  onRate: (value: number) => void;
}) {
  const [value, setValue] = useState(50);
  const labelId = useId();
  const guessId = useId();
  return (
    <form
      className="phrase-rating"
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled) onRate(value);
      }}
    >
      <p id={guessId}>
        <strong>{nickname}</strong> · «{guess.text}»
      </p>
      <div className="phrase-rating-labels">
        <label id={labelId} htmlFor={`${labelId}-slider`}>
          Близость догадки
        </label>
        <output htmlFor={`${labelId}-slider`}>{value} из 100</output>
      </div>
      <input
        id={`${labelId}-slider`}
        className="phrase-rating-slider"
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        aria-labelledby={`${labelId} ${guessId}`}
        disabled={disabled}
        onChange={(event) => setValue(event.currentTarget.valueAsNumber)}
      />
      <div className="phrase-rating-labels" aria-hidden="true">
        <span>0 · Холодно</span>
        <span>100 · Горячо</span>
      </div>
      <GameButton tone="primary" type="submit" disabled={disabled}>
        Отправить оценку
      </GameButton>
    </form>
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
  const pendingGuesses = guesses.filter(
    (guess) => guess.feedback === undefined,
  );
  const ownPendingGuess = pendingGuesses.find(
    (g) => g.playerId === state.selfId,
  );
  const ratedGuesses = guesses.filter((guess) => guess.feedback !== undefined);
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
              <p>Оцените близость догадки. Оценка 100 завершает раунд.</p>
              <div aria-live="polite">
                {!pendingGuesses.length && <p>Ждём догадку.</p>}
                {pendingGuesses.map((guess) => (
                  <GuessRating
                    key={guess.id}
                    guess={guess}
                    nickname={
                      state.players.find((p) => p.id === guess.playerId)
                        ?.nickname
                    }
                    disabled={!canAct}
                    onRate={(feedback) =>
                      void act("gradeGuess", {
                        ...turn,
                        guessId: guess.id,
                        feedback,
                      })
                    }
                  />
                ))}
              </div>
            </>
          ) : (
            <>
              <p>Догадки оценивает {speaker?.nickname}.</p>
              {ownPendingGuess && (
                <p className="phrase-guess" role="status">
                  «{ownPendingGuess.text}» · Ждём оценки автора
                </p>
              )}
              {!ownPendingGuess && form("guess", "Отправить догадку")}
            </>
          )}
          <section className="phrase-guess-feed">
            <h3>Общая лента догадок</h3>
            <div aria-live="polite">
              {ratedGuesses.length ? (
                <GuessList guesses={ratedGuesses} players={state.players} />
              ) : (
                <p>Здесь появятся оценённые догадки.</p>
              )}
            </div>
          </section>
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
                state.players.find((p) => p.id === h.winner)?.nickname +
                (h.guesses?.some((guess) => guess.feedback === 100)
                  ? " · 100 из 100"
                  : "")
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
