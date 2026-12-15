import type { State, RevealTurn } from "../../shared/types.js";
import { GameButton, PlayerAvatar, ProgressSegments } from "./game-ui.js";
import { ImageStage } from "./round-screen.js";
import { PromptDiff } from "./prompt-diff.js";

type RevealedChain = NonNullable<State["reveal"]>["chains"][number];
type RevealCommand = "next" | "nextChain" | "return";

const reasons: Record<string, string> = {
  timeout: "Время вышло",
  round_timeout: "Истекло время ожидания генерации",
  interrupted: "Генерация прервана перезапуском сервера",
  content_rejected: "Провайдер отклонил содержание. Текст скрыт.",
  rate_limit: "Провайдер ограничил частоту запросов",
  misconfigured: "Генератор временно недоступен",
  invalid_response: "Не удалось получить корректное изображение",
  unknown: "Генерация не удалась",
  transient: "Ошибка провайдера",
  aborted: "Игра завершена ведущим",
};

function TurnAuthor({
  turn,
  compact = false,
  total,
}: {
  turn: RevealTurn;
  compact?: boolean;
  total: number;
}) {
  return (
    <header className="game-turn-author">
      <PlayerAvatar player={turn} />
      <div>
        <strong>
          {compact ? `Ход ${turn.round} · ${turn.author}` : turn.author}
        </strong>
        {(!compact || turn.auto) && (
          <small>
            {!compact && `Ход ${turn.round} из ${total}`}
            {turn.auto && <>{!compact && " · "}Автоматическая идея</>}
          </small>
        )}
      </div>
    </header>
  );
}

function TurnOutcome({ turn }: { turn: RevealTurn }) {
  if (turn.status === "success" && turn.modifierOutcome !== "not_applied")
    return null;
  return (
    <div className="game-turn-outcome">
      {turn.modifierOutcome === "not_applied" && (
        <p>Модификатор не сработал — описание сохранено.</p>
      )}
      {turn.status !== "success" && (
        <p>
          {turn.status === "skipped"
            ? "Ход пропущен."
            : (reasons[turn.reason ?? ""] ?? "Ошибка генерации.")}{" "}
          {turn.imageId
            ? "Передана предыдущая картинка."
            : "Следующий игрок начинает с новой идеи."}
        </p>
      )}
    </div>
  );
}

function TurnPrompts({
  turn,
  compact = false,
}: {
  turn: RevealTurn;
  compact?: boolean;
}) {
  return (
    <>
      <div className="game-turn-original">
        {!compact && <span>Исходный промпт</span>}
        <p>
          {turn.status === "rejected"
            ? "Содержание отклонено провайдером. Текст скрыт."
            : turn.originalPrompt || "Игрок пропустил ход"}
        </p>
      </div>
      <div className="game-turn-generated">
        <strong>{turn.modifier?.name ?? "Без модификатора"}</strong>
        {turn.status !== "rejected" &&
          turn.originalPrompt &&
          turn.effectivePrompt && (
            <>
              {!compact && (
                <span>
                  {turn.modifierOutcome === "applied"
                    ? "Что изменила нейронка"
                    : "Текст для генерации"}
                </span>
              )}
              <PromptDiff
                before={turn.originalPrompt}
                after={turn.effectivePrompt}
              />
            </>
          )}
      </div>
    </>
  );
}

function FeaturedTurn({ turn, total }: { turn: RevealTurn; total: number }) {
  return (
    <article className="game-featured-turn">
      {turn.imageId ? (
        <ImageStage
          imageId={turn.imageId}
          alt={`Результат хода ${turn.round}`}
          variant="reveal"
        />
      ) : (
        <div className="game-missing-image">Картинка не появилась</div>
      )}
      <div className="game-featured-copy">
        <TurnAuthor turn={turn} total={total} />
        <TurnPrompts turn={turn} />
        <TurnOutcome turn={turn} />
      </div>
    </article>
  );
}

function HistoryRows({
  turns,
  total,
  finished,
}: {
  turns: RevealTurn[];
  total: number;
  finished: boolean;
}) {
  if (!turns.length) return null;
  return (
    <section className="game-chain-history">
      <h2>{finished ? "Все ходы этой цепочки" : "Предыдущие ходы"}</h2>
      {turns.map((turn) => (
        <article className="game-history-row" key={turn.id}>
          <div className="game-history-image">
            {turn.imageId ? (
              <img
                src={`/api/images/${turn.imageId}`}
                alt={`Результат хода ${turn.round}`}
              />
            ) : (
              <span>Картинки нет</span>
            )}
          </div>
          <div className="game-history-copy">
            <TurnAuthor turn={turn} compact total={total} />
            <TurnPrompts turn={turn} compact />
            <TurnOutcome turn={turn} />
          </div>
        </article>
      ))}
    </section>
  );
}

function ChainComparison({ from, to }: { from: string; to: string }) {
  return (
    <div className="game-chain-comparison">
      <figure>
        <figcaption>Как всё начиналось</figcaption>
        <ImageStage imageId={from} alt="Начало цепочки" variant="comparison" />
      </figure>
      <figure>
        <figcaption>К чему пришли</figcaption>
        <ImageStage imageId={to} alt="Конец цепочки" variant="comparison" />
      </figure>
    </div>
  );
}

export function RevealScreen({
  room,
  chain,
  host,
  disabled,
  onSelectChain,
  onAdvance,
}: {
  room: State;
  chain?: RevealedChain;
  host: boolean;
  disabled: boolean;
  onSelectChain: (index: number) => void;
  onAdvance: (command: RevealCommand) => void;
}) {
  const reveal = room.reveal;
  if (!reveal) return null;
  const total = room.roundCount ?? 0;
  const finished = room.phase === "FINISHED";
  const endOfChain = reveal.step >= total - 1;
  const complete = !!chain && chain.turns.length === total;
  const first = chain?.turns[0]?.imageId;
  const last = chain?.turns.at(-1);
  const gif = complete && chain.turns.some((turn) => turn.imageId);
  const hideTabs = !finished && reveal.chains.length < 2;
  const command: RevealCommand = finished
    ? "return"
    : endOfChain
      ? "nextChain"
      : "next";
  return (
    <section
      className="game-primary game-panel game-reveal"
      aria-labelledby="reveal-title"
    >
      <div className="game-reveal-heading">
        <div>
          <h1 id="reveal-title">
            {finished ? "Вот это нейрохаос!" : "Раскрываем превращения"}
          </h1>
          {!finished && (
            <p>
              {host
                ? "Открывай ходы по одному — все смотрят вместе."
                : "Ведущий открывает историю. Все видят одни и те же ходы."}
            </p>
          )}
        </div>
        {!finished && (
          <span className="game-chain-badge">
            Цепочка {(chain?.index ?? reveal.chain) + 1} из {total}
          </span>
        )}
        {finished && gif && (
          <a
            className="game-button game-button-secondary"
            download
            href={`/api/rooms/${room.code}/matches/${room.matchId}/chains/${chain.index}/gif`}
          >
            Скачать GIF
          </a>
        )}
      </div>
      {!hideTabs && (
        <div
          className="game-chain-tabs"
          role="group"
          aria-label="Выбор цепочки"
        >
          {reveal.chains.map(({ index }) => (
            <GameButton
              key={index}
              tone={chain?.index === index ? "primary" : "secondary"}
              aria-pressed={chain?.index === index}
              onClick={() => onSelectChain(index)}
            >
              Цепочка {index + 1}
            </GameButton>
          ))}
        </div>
      )}
      {chain?.phrase && <h2 className="game-chain-phrase">«{chain.phrase}»</h2>}
      {!finished && last && <FeaturedTurn turn={last} total={total} />}
      {finished && first && last?.imageId && (
        <ChainComparison from={first} to={last.imageId} />
      )}
      {chain && (
        <HistoryRows
          turns={finished ? chain.turns : chain.turns.slice(0, -1)}
          total={total}
          finished={finished}
        />
      )}
      {!finished && gif && (
        <a
          className="game-button game-button-secondary game-reveal-download"
          download
          href={`/api/rooms/${room.code}/matches/${room.matchId}/chains/${chain.index}/gif`}
        >
          Скачать GIF
        </a>
      )}
      <div className="game-reveal-footer" data-finished={finished}>
        {!finished && chain && (
          <ProgressSegments
            total={total}
            done={chain.turns.length}
            label="Открыто ходов"
            caption={`${chain.turns.length === 1 ? "Открыт" : "Открыто"} ${chain.turns.length} из ${total} ходов`}
          />
        )}
        {host ? (
          <GameButton
            tone="primary"
            disabled={disabled}
            onClick={() => onAdvance(command)}
          >
            {finished
              ? "Вернуться в лобби"
              : endOfChain
                ? "Следующая цепочка"
                : "Следующий ход"}
          </GameButton>
        ) : (
          <p>
            {finished
              ? "Ведущий может вернуть всех в лобби"
              : "Ждём следующий ход от ведущего"}
          </p>
        )}
      </div>
    </section>
  );
}
