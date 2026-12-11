import { useState, type CSSProperties } from "react";
import { timers, type Settings } from "../../shared/types.js";

export type RoomOptions = Required<Settings>;

const modes = [
  {
    value: "phrases",
    icon: "💬",
    title: "Объясни фразу",
    text: "Один игрок объясняет секретную фразу картинками, остальные угадывают. Каждый объясняет один раз.",
  },
  {
    value: "chaos",
    icon: "⚡",
    title: "Нейрохаос",
    text: "Модификаторы меняют промпты. Хаос растёт с каждым раундом.",
  },
  {
    value: "classic",
    icon: "✦",
    title: "Обычный",
    text: "Испорченный телефон с нейросетью без модификаторов.",
  },
] as const;

const modifiers = [
  {
    value: "individual",
    icon: "🎲",
    title: "У каждого свой",
    text: "Модификатор выбирается отдельно для каждого игрока.",
  },
  {
    value: "shared",
    icon: "♟",
    title: "Один на всех",
    text: "У всех игроков в раунде один модификатор.",
  },
] as const;

function ChoiceCards<T extends string>({
  name,
  value,
  choices,
  onChange,
}: {
  name: string;
  value: T;
  choices: readonly { value: T; icon: string; title: string; text: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="room-choice-grid">
      {choices.map((choice) => (
        <label className="room-choice" key={choice.value}>
          <input
            className="sr-only"
            type="radio"
            name={name}
            value={choice.value}
            checked={choice.value === value}
            onChange={() => onChange(choice.value)}
          />
          <span className="room-choice-title">
            <span aria-hidden="true">{choice.icon}</span> {choice.title}
          </span>
          <span className="room-choice-copy">{choice.text}</span>
          <span className="room-choice-mark" aria-hidden="true">
            {choice.value === value ? "✓" : ""}
          </span>
        </label>
      ))}
    </div>
  );
}

export function RoomOptionsPanel({
  value,
  onChange,
  disabled,
}: {
  value: RoomOptions;
  onChange: (value: RoomOptions) => void;
  disabled: boolean;
}) {
  const [draftChaos, setDraftChaos] = useState<number | null>(null);
  const chaos = draftChaos ?? value.chaosMax;
  const commitChaos = () => {
    if (draftChaos === null) return;
    setDraftChaos(null);
    if (!disabled && draftChaos !== value.chaosMax)
      onChange({ ...value, chaosMax: draftChaos });
  };
  return (
    <fieldset
      className="room-options"
      disabled={disabled}
      aria-label="Настройки комнаты"
    >
      <fieldset>
        <legend>
          <span aria-hidden="true">🎮</span> Режим игры
        </legend>
        <ChoiceCards
          name="gameMode"
          value={value.gameMode}
          choices={modes}
          onChange={(gameMode) => onChange({ ...value, gameMode })}
        />
      </fieldset>
      <div className="room-options-parameters">
        <h3>
          <span aria-hidden="true">⚙</span> Параметры игры
        </h3>
        <fieldset className="room-timer">
          <legend>
            <span aria-hidden="true">◷</span> Время на промпт
          </legend>
          <div className="room-time-options">
            {timers.map((seconds) => (
              <label key={seconds}>
                <input
                  className="sr-only"
                  type="radio"
                  name="writeSeconds"
                  checked={seconds === value.writeSeconds}
                  onChange={() => onChange({ ...value, writeSeconds: seconds })}
                />
                {seconds} с
              </label>
            ))}
          </div>
        </fieldset>
        {value.gameMode === "chaos" && (
          <>
            <fieldset className="room-modifier-options">
              <legend>
                <span aria-hidden="true">◈</span> Модификаторы
              </legend>
              <ChoiceCards
                name="modifierMode"
                value={value.modifierMode}
                choices={modifiers}
                onChange={(modifierMode) =>
                  onChange({ ...value, modifierMode })
                }
              />
            </fieldset>
            <div className="room-chaos-options">
              <label htmlFor="chaos-max">
                <span aria-hidden="true">🧠</span> Уровень нейрохаоса
              </label>
              <div className="room-chaos-scale">
                <input
                  id="chaos-max"
                  type="range"
                  min="25"
                  max="100"
                  step="5"
                  value={chaos}
                  aria-valuetext={`${chaos}%`}
                  aria-describedby="chaos-max-help"
                  style={
                    {
                      "--chaos-fill": `${((chaos - 25) / 75) * 100}%`,
                    } as CSSProperties
                  }
                  onChange={(e) => setDraftChaos(e.currentTarget.valueAsNumber)}
                  onPointerUp={commitChaos}
                  onPointerCancel={() => setDraftChaos(null)}
                  onKeyUp={commitChaos}
                  onBlur={commitChaos}
                />
                <output htmlFor="chaos-max">{chaos}%</output>
              </div>
              <div className="room-chaos-labels" aria-hidden="true">
                <span>Мягкий хаос</span>
                <span>Баланс</span>
                <span>Буга-буга</span>
                <span>Алё-люну!</span>
              </div>
              <p id="chaos-max-help">
                Это уровень к последнему раунду. Чем он выше, тем чаще и сильнее
                меняются промпты.
              </p>
            </div>
          </>
        )}
      </div>
    </fieldset>
  );
}
