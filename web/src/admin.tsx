import { GameButton, GameNotice, TextField } from "./game-ui.js";
import { AvatarEditor } from "./avatar-editor.js";
import { BotSeat } from "./bot-seat.js";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  defaultSettings,
  themes,
  type Settings,
  type Theme,
} from "../../shared/types.js";
import { RoomOptionsPanel } from "./room-options.js";
import {
  GenerationSettingsPanel,
  ManualGenerationQueue,
} from "./admin-generation.js";
import type { ManualGeneration } from "../../shared/generation.js";
type RoomInfo = {
  name: string;
  code: string;
  phase: string;
  demo?: boolean;
  phrases: string[];
  settings: Settings;
  theme: Theme;
  pausedAt?: number;
  round?: number;
  roundId?: string;
  serverNow: number;
  deadlineAt?: number;
  players: {
    id: string;
    name: string;
    host: boolean;
    bot?: boolean;
    connected: boolean;
    avatarImage?: string;
  }[];
};
type Dashboard = {
  demo: boolean;
  rooms: RoomInfo[];
  phrases: string[];
  manualTasks: ManualGeneration[];
};
const names = {
  original: "Исходная",
  ocean: "Океан",
  sunset: "Закат",
  mint: "Мята",
};
const phases: Record<string, string> = {
  LOBBY: "Лобби",
  WRITING: "Идёт раунд",
  GENERATING: "Генерация",
  REVEAL: "Раскрытие",
  FINISHED: "Итоги",
  CLOSED: "Закрыта",
};
function HoldButton({
  ms,
  disabled,
  children,
  action,
}: {
  ms: number;
  disabled?: boolean;
  children: string;
  action: () => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    [held, setHeld] = useState(false);
  const cancel = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    setHeld(false);
  };
  useEffect(() => {
    window.addEventListener("blur", cancel);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("blur", cancel);
    };
  }, []);
  useEffect(() => {
    if (disabled) cancel();
  }, [disabled]);
  const start = () => {
    if (disabled || timer.current !== undefined) return;
    setHeld(true);
    timer.current = setTimeout(() => {
      cancel();
      action();
    }, ms);
  };
  return (
    <GameButton
      type="button"
      className={held ? "hold-button holding" : "hold-button"}
      style={{ "--hold": ms + "ms" } as CSSProperties}
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button === 0) {
          e.currentTarget.setPointerCapture(e.pointerId);
          start();
        }
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onBlur={cancel}
      onKeyDown={(e) => {
        if ([" ", "Enter"].includes(e.key)) {
          e.preventDefault();
          if (!e.repeat) start();
        }
      }}
      onKeyUp={cancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span>
        {children} · {ms / 1000} с
      </span>
    </GameButton>
  );
}
export function AdminPanel({
  api,
  currentRoom,
  copyText,
  close,
  onModeChange,
}: {
  currentRoom?: string;
  copyText: (value: string) => Promise<boolean>;
  api: (path: string, body?: unknown, timeout?: number) => Promise<any>;
  close: () => void;
  onModeChange: (demo: boolean) => void;
}) {
  const [data, setData] = useState<Dashboard>(),
    [code, setCode] = useState(""),
    [selected, select] = useState(currentRoom || "global"),
    [botId, setBotId] = useState(""),
    [phrase, setPhrase] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [seconds, setSeconds] = useState(30);
  const logged = !!data;
  useEffect(() => {
    let active = true,
      inFlight = false;
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const next = await api("/admin/dashboard");
        if (active) setData(next);
      } catch (e) {
        if (active && logged) {
          setError((e as Error).message);
          if ((e as Error).message.includes("код администратора"))
            setData(undefined);
        }
      } finally {
        inFlight = false;
      }
    };
    void refresh();
    const id = logged ? setInterval(refresh, 1000) : undefined;
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [logged, api]);
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const refresh = async () => setData(await api("/admin/dashboard"));
  const room = data?.rooms.find((r) => r.code === selected);
  const pool = selected === "global" ? data?.phrases : room?.phrases;
  const addBotButton = (target: RoomInfo) => (
    <GameButton
      disabled={busy || target.players.length >= 8}
      aria-label={"Добавить бота в комнату " + target.name + " " + target.code}
      onClick={() =>
        void run(async () => {
          await api("/admin/" + target.code + "/add-bot", {});
          await refresh();
        })
      }
    >
      Добавить бота · {target.players.length}/8
    </GameButton>
  );
  const action = (body: Record<string, unknown>) =>
    void run(async () => {
      await api("/admin/" + selected + "/action", {
        roundId: room?.roundId,
        ...body,
      });
      await refresh();
    });
  return (
    <section className="game-panel admin-panel" data-login={!data}>
      <GameButton onClick={close}>
        {currentRoom ? "Вернуться в комнату" : "В главное лобби"}
      </GameButton>
      <h1>{data ? "Управление сервером" : "Вход администратора"}</h1>
      {error && <GameNotice alert>{error}</GameNotice>}
      {!data ? (
        <form
          className="game-support-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api("/admin/login", { code });
              setCode("");
              await refresh();
            });
          }}
        >
          <TextField
            label="Код администратора"
            type="password"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <GameButton disabled={busy} tone="primary" type="submit">
            Войти
          </GameButton>
        </form>
      ) : (
        <>
          <nav aria-label="Управление сервером">
            <GameButton
              aria-pressed={selected === "generation"}
              onClick={() => {
                select("generation");
                setError("");
              }}
            >
              Генерация
              {data.manualTasks.length > 0 && " · " + data.manualTasks.length}
            </GameButton>
            {[{ code: "global", name: "Все комнаты" }, ...data.rooms].map(
              (r) => (
                <GameButton
                  key={r.code}
                  aria-pressed={selected === r.code}
                  onClick={() => {
                    select(r.code);
                    setBotId("");
                    setPhrase("");
                    setError("");
                  }}
                >
                  {r.name}
                  {r.code !== "global" && " · " + r.code}
                </GameButton>
              ),
            )}
          </nav>
          {selected === "generation" && (
            <>
              <ManualGenerationQueue
                tasks={data.manualTasks}
                api={api}
                copyText={copyText}
                refresh={refresh}
              />
              <GenerationSettingsPanel
                api={api}
                demo={data.demo}
                onModeChange={(demo) => {
                  setData((current) => current && { ...current, demo });
                  onModeChange(demo);
                }}
              />
            </>
          )}
          {selected === "global" &&
            data.demo &&
            data.rooms.some((r) => r.phase === "LOBBY") && (
              <section className="admin-section">
                <h2>Комнаты в лобби</h2>
                {data.rooms
                  .filter((r) => r.phase === "LOBBY")
                  .map((r) => (
                    <div className="admin-room-row" key={r.code}>
                      <strong>
                        {r.name} · {r.code}
                      </strong>
                      {addBotButton(r)}
                    </div>
                  ))}
              </section>
            )}
          {selected !== "generation" && !data.rooms.length && (
            <p>На сервере пока нет комнат.</p>
          )}
          {room && (
            <>
              <h2>
                {room.name} · {room.code}
              </h2>
              <p aria-live="off">
                {room.pausedAt ? "Пауза" : phases[room.phase]}{" "}
                {room.round && " · Раунд " + room.round}{" "}
                {room.deadlineAt &&
                  " · " +
                    Math.max(
                      0,
                      Math.ceil(
                        (room.deadlineAt - (room.pausedAt ?? room.serverNow)) /
                          1000,
                      ),
                    ) +
                    " с"}
              </p>
              {data.manualTasks.some((task) => task.roomCode === room.code) && (
                <ManualGenerationQueue
                  tasks={data.manualTasks.filter(
                    (task) => task.roomCode === room.code,
                  )}
                  api={api}
                  copyText={copyText}
                  refresh={refresh}
                />
              )}
              <div className="admin-actions">
                <label className="game-field">
                  <span>Тема комнаты</span>
                  <select
                    value={room.theme}
                    onChange={(e) =>
                      action({ action: "theme", theme: e.target.value })
                    }
                  >
                    {themes.map((t) => (
                      <option key={t} value={t}>
                        {names[t]}
                      </option>
                    ))}
                  </select>
                </label>
                {room.roundId && room.phase !== "CLOSED" && (
                  <>
                    <GameButton
                      disabled={busy || room.phase === "FINISHED"}
                      onClick={() =>
                        action({ action: room.pausedAt ? "resume" : "pause" })
                      }
                    >
                      {room.pausedAt ? "Продолжить" : "Пауза"}
                    </GameButton>
                    <GameButton
                      disabled={busy}
                      onClick={() => action({ action: "stop" })}
                    >
                      Остановить и вернуть в лобби
                    </GameButton>
                  </>
                )}
                {room.deadlineAt && (
                  <>
                    <TextField
                      label="Секунды"
                      type="number"
                      min={1}
                      max={600}
                      value={seconds}
                      onChange={(e) => setSeconds(Number(e.target.value))}
                    />
                    <GameButton
                      disabled={
                        busy ||
                        !Number.isInteger(seconds) ||
                        seconds < 1 ||
                        seconds > 600
                      }
                      onClick={() => action({ action: "time", seconds })}
                    >
                      Добавить время
                    </GameButton>
                  </>
                )}
              </div>
              <h3>Игроки</h3>
              {data.demo && room.phase === "LOBBY" && addBotButton(room)}
              {(room.demo ?? data.demo) &&
                room.players.some((p) => p.id === botId && p.bot) && (
                  <BotSeat
                    key={room.code + botId}
                    api={api}
                    room={room.code}
                    id={botId}
                    close={() => setBotId("")}
                  />
                )}
              <ul className="admin-players">
                {room.players.map((p) => (
                  <li key={p.id}>
                    {p.avatarImage && (
                      <img
                        className="game-avatar game-avatar-photo"
                        width={32}
                        height={32}
                        src={p.avatarImage}
                        alt=""
                      />
                    )}
                    {p.name} ·{" "}
                    {p.bot
                      ? "демо-бот"
                      : p.connected
                        ? "на связи"
                        : "не в сети"}{" "}
                    {p.host && "· ведущий"}{" "}
                    {(room.demo ?? data.demo) && p.bot && (
                      <GameButton onClick={() => setBotId(p.id)}>
                        Играть за бота
                      </GameButton>
                    )}
                    {(room.demo ?? data.demo) && p.bot && (
                      <details>
                        <summary>Изменить профиль бота</summary>
                        <form
                          className="game-support-form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const nickname = (
                              e.currentTarget.elements.namedItem(
                                "nickname",
                              ) as HTMLInputElement
                            ).value.trim();
                            void run(async () => {
                              await api(
                                "/admin/" +
                                  room.code +
                                  "/bots/" +
                                  p.id +
                                  "/profile",
                                { nickname },
                              );
                              await refresh();
                            });
                          }}
                        >
                          <TextField
                            label="Ник бота"
                            name="nickname"
                            required
                            maxLength={24}
                            defaultValue={p.name}
                          />
                          <GameButton disabled={busy} type="submit">
                            Сохранить ник
                          </GameButton>
                        </form>
                        <AvatarEditor
                          onSave={async (avatarImage) => {
                            await api(
                              "/admin/" +
                                room.code +
                                "/bots/" +
                                p.id +
                                "/profile",
                              { avatarImage },
                            );
                            await refresh();
                          }}
                        />
                      </details>
                    )}
                    <GameButton
                      disabled={busy}
                      className="game-danger-button"
                      onClick={() => action({ action: "kick", id: p.id })}
                    >
                      Исключить
                    </GameButton>
                  </li>
                ))}
              </ul>
              <RoomOptionsPanel
                value={{ ...defaultSettings, ...room.settings }}
                disabled={busy || room.phase !== "LOBBY"}
                onChange={(settings) =>
                  void run(async () => {
                    await api("/admin/" + selected + "/settings", settings);
                    await refresh();
                  })
                }
              />
            </>
          )}
          {pool && (
            <>
              <h2>{room ? "Фразы комнаты" : "Глобальные фразы"}</h2>
              <ul className="admin-phrases">
                {pool.map((s) => (
                  <li key={s}>
                    <span>{s}</span>
                    <GameButton
                      type="button"
                      aria-label={"Удалить фразу " + s}
                      disabled={
                        busy ||
                        pool.length <= 8 ||
                        (selected === "global" &&
                          data.rooms.some(
                            (r) =>
                              r.phrases.includes(s) && r.phrases.length <= 8,
                          ))
                      }
                      className="game-danger-button"
                      onClick={() =>
                        void run(async () => {
                          await api("/admin/" + selected + "/remove-phrase", {
                            phrase: s,
                          });
                          await refresh();
                        })
                      }
                    >
                      ×
                    </GameButton>
                  </li>
                ))}
              </ul>
              <TextField
                label="Новая фраза"
                maxLength={240}
                value={phrase}
                onChange={(e) => setPhrase(e.target.value)}
                placeholder="Бочка с | литэнерджи / Lit Energy |"
              />
              <HoldButton
                key={selected}
                ms={1000}
                disabled={busy || !phrase.trim()}
                action={() =>
                  void run(async () => {
                    await api("/admin/" + selected + "/phrase", { phrase });
                    setPhrase("");
                    await refresh();
                  })
                }
              >
                Удерживайте, чтобы добавить
              </HoldButton>
            </>
          )}
          {selected !== "generation" && (
            <>
              <hr />
              <h2>Сброс сервера</h2>
              <p>
                Удалит все комнаты, игроков, изображения и добавленные фразы.
              </p>
              <HoldButton
                ms={3000}
                disabled={busy}
                action={() =>
                  void run(async () => {
                    await api("/admin/reset", {});
                    setData(undefined);
                    select("global");
                    setPhrase("");
                  })
                }
              >
                Удерживайте для сброса сервера
              </HoldButton>
            </>
          )}
        </>
      )}
    </section>
  );
}
