import { useState, type CSSProperties } from "react";
import { timers, type Settings } from "../../shared/types.js";
import { GameIcon } from "./game-ui.js";

export type RoomOptions = Required<Settings>;

const modes = [
  {
    value: "phrases",
    title: "Объясни фразу",
    text: "Сделайте по картинке, затем по очереди угадывайте фразы.",
  },
  {
    value: "chaos",
    title: "Нейрохаос",
    text: "Промпты меняются. С каждым раундом хаос растёт.",
  },
  {
    value: "classic",
    title: "Обычный",
    text: "Передавайте картинки по цепочке без модификаторов.",
  },
] as const;

const modifiers = [
  {
    value: "individual",
    title: "У каждого свой",
    text: "У игроков могут быть разные эффекты.",
  },
  {
    value: "shared",
    title: "Один на всех",
    text: "В раунде у всех один эффект.",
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
  choices: readonly { value: T; title: string; text: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="room-choice-grid">
      {choices.map((choice) => (
        <label
          className="room-choice"
          key={choice.value}
          data-choice={choice.value}
        >
          <input
            className="sr-only"
            type="radio"
            name={name}
            value={choice.value}
            checked={choice.value === value}
            onChange={() => onChange(choice.value)}
          />
          <span className="room-choice-title">
            {choice.value === "chaos" && <GameIcon name="wand" />}{" "}
            {choice.title}
          </span>
          <span className="room-choice-copy">{choice.text}</span>
          <span className="room-choice-mark" aria-hidden="true" />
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
        <legend>Режим игры</legend>
        <ChoiceCards
          name="gameMode"
          value={value.gameMode}
          choices={modes}
          onChange={(gameMode) => onChange({ ...value, gameMode })}
        />
      </fieldset>
      <div className="room-options-parameters">
        <fieldset className="room-timer">
          <legend>Время на промпт</legend>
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
              <legend>Модификаторы</legend>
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
              <div className="room-chaos-heading">
                <span className="room-chaos-symbol">
                  <GameIcon name="flame" />
                </span>
                <div>
                  <label htmlFor="chaos-max">Уровень нейрохаоса</label>
                  <p id="chaos-max-help">
                    К последнему раунду. Чем выше уровень, тем сильнее и чаще
                    меняются промпты.
                  </p>
                </div>
                <output htmlFor="chaos-max">{chaos}%</output>
              </div>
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
              </div>
              <div className="room-chaos-labels" aria-hidden="true">
                <span>Мягкий хаос</span>
                <span>Баланс</span>
                <span>Буга-буга</span>
                <span>Алё-люну!</span>
              </div>
            </div>
          </>
        )}
      </div>
    </fieldset>
  );
}
