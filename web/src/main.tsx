import { AvatarEditor } from "./avatar-editor.js";
import { AdminPanel } from "./admin.js";
import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import type { State, RevealTurn } from "../../shared/types.js";
import { avatars, defaultSettings } from "../../shared/types.js";
import { RoomOptionsPanel } from "./room-options.js";
import { RoomIcon } from "./room-icon.js";
import "@fontsource/nunito/cyrillic-600.css";
import "@fontsource/nunito/cyrillic-800.css";
import "@fontsource/nunito/cyrillic-900.css";
import "@fontsource/nunito/latin-600.css";
import "@fontsource/nunito/latin-800.css";
import "@fontsource/nunito/latin-900.css";
import "./style.css";
import { commandId } from "./command-id.js";
function countLabel(n: number, one: string, few: string, many: string) {
  return n === 1 ? one : n >= 2 && n <= 4 ? few : many;
}
async function api(path: string, body?: unknown, timeout = 8000) {
  const res = await fetch(`/api${path}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Не удалось связаться с сервером");
  return data;
}
async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const field = document.createElement("textarea");
    const previousFocus = document.activeElement as HTMLElement | null;
    field.value = value;
    field.style.cssText = "position:fixed;inset:0 auto auto 0;opacity:0";
    field.readOnly = true;
    document.body.append(field);
    field.select();
    field.setSelectionRange(0, value.length);
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      field.remove();
      previousFocus?.focus();
    }
  }
}
function CloudBank({ className }: { className: string }) {
  return (
    <div className={`cloud-bank ${className}`} aria-hidden="true">
      <i className="cloud cloud-back" />
      <i className="cloud cloud-front" />
      <i className="cloud cloud-side" />
    </div>
  );
}
function Robot({ large = false }: { large?: boolean }) {
  return (
    <svg
      className={large ? "robot large" : "robot"}
      viewBox="0 0 220 210"
      role="img"
      aria-label="Дружелюбный робот"
    >
      <defs>
        <linearGradient id={large ? "body-lg" : "body-sm"} x2="1" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#c1a0ff" />
        </linearGradient>
      </defs>
      <path d="M112 51V25" stroke="#dbbfff" strokeWidth="7" />
      <circle cx="112" cy="20" r="10" fill="#ffcf70" />
      <rect x="11" y="88" width="28" height="57" rx="14" fill="#b56bff" />
      <rect x="181" y="88" width="28" height="57" rx="14" fill="#b56bff" />
      <rect
        x="30"
        y="49"
        width="160"
        height="126"
        rx="38"
        fill={`url(#${large ? "body-lg" : "body-sm"})`}
      />
      <rect x="44" y="65" width="132" height="92" rx="28" fill="#2c1958" />
      <path
        d="M70 100Q80 88 90 100M130 100Q140 88 150 100"
        stroke="#fff"
        strokeWidth="8"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M93 125Q110 144 128 125"
        stroke="#f6b1e7"
        strokeWidth="7"
        strokeLinecap="round"
        fill="none"
      />
      <ellipse cx="64" cy="118" rx="9" ry="5" fill="#bc7fff" />
      <ellipse cx="157" cy="118" rx="9" ry="5" fill="#bc7fff" />
      <path
        d="M83 179L73 191M139 179L149 191"
        stroke="#bda0f9"
        strokeWidth="14"
        strokeLinecap="round"
      />
    </svg>
  );
}
function ModifierCard({
  state,
  inline = false,
}: {
  state: State;
  inline?: boolean;
}) {
  if (["classic", "phrases"].includes(state.settings.gameMode || ""))
    return null;
  return (
    <aside
      className={`modifier-panel panel ${inline ? "inline-modifier" : "desktop-modifier"}`}
    >
      <span className="eyebrow">
        {state.settings.modifierMode === "shared"
          ? "ОБЩИЙ МОДИФИКАТОР"
          : "ТВОЙ МОДИФИКАТОР"}
      </span>
      <div
        className={`modifier-card ${state.ownTask?.modifier ? "has-effect" : ""}`}
      >
        <span className="modifier-icon">
          {state.ownTask?.modifier?.icon || "✨"}
        </span>
        <h2>{state.ownTask?.modifier?.name || "Без модификатора"}</h2>
        <p>
          {state.ownTask?.modifier?.description ||
            "Нейронка постарается следовать твоей идее. Пока всё под контролем."}
        </p>
      </div>
      <p className="modifier-note">
        {state.ownTask?.modifier
          ? "Эффект применится после отправки. Что именно изменилось — узнаете в финале."
          : "Хаос растёт с каждым раундом. Дальше будет интереснее."}
      </p>
      <div className="secret-note">
        ◈<span>Своя картинка и история цепочки откроются только в финале.</span>
      </div>
    </aside>
  );
}
function Diff({ before, after }: { before: string; after: string }) {
  const a = before.split(/(\s+)/),
    b = after.split(/(\s+)/);
  const d = Array.from({ length: a.length + 1 }, () =>
    Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      d[i][j] =
        a[i] === b[j]
          ? d[i + 1][j + 1] + 1
          : Math.max(d[i + 1][j], d[i][j + 1]);
  const parts: React.ReactNode[] = [];
  let i = 0,
    j = 0,
    k = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      parts.push(<span key={k++}>{a[i++]}</span>);
      j++;
    } else if (j < b.length && (i === a.length || d[i][j + 1] >= d[i + 1][j]))
      parts.push(<ins key={k++}>{b[j++]}</ins>);
    else parts.push(<del key={k++}>{a[i++]}</del>);
  }
  return <p className="diff">{parts}</p>;
}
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
function PlayerAvatar({
  player,
}: {
  player: { avatarId: number; avatarImage?: string };
}) {
  return player.avatarImage ? (
    <img className="avatar photo-avatar" src={player.avatarImage} alt="" />
  ) : (
    <span className="avatar">{avatars[player.avatarId]}</span>
  );
}
function RevealCard({ turn }: { turn: RevealTurn }) {
  return (
    <article className="reveal-card">
      <div className="turn-heading">
        <PlayerAvatar player={turn} />
        <div>
          <strong>{turn.author}</strong>
          <small>
            Ход {turn.round}
            {turn.auto ? " · Автоматическая идея" : ""}
          </small>
        </div>
        <span className="tag">
          {turn.modifier?.icon} {turn.modifier?.name || "Без модификатора"}
        </span>
      </div>
      {turn.status === "rejected" ? (
        <p className="notice">Содержание отклонено провайдером. Текст скрыт.</p>
      ) : (
        <>
          <span className="eyebrow">Исходный промпт</span>
          <p className="original">
            {turn.originalPrompt || "Игрок пропустил ход"}
          </p>
          {turn.originalPrompt && turn.effectivePrompt && (
            <>
              <span className="eyebrow">
                {turn.modifierOutcome === "applied"
                  ? "Что изменила нейронка"
                  : "Текст для генерации"}
              </span>
              <Diff before={turn.originalPrompt} after={turn.effectivePrompt} />
            </>
          )}
        </>
      )}
      {turn.modifierOutcome === "not_applied" && (
        <p className="muted">Модификатор не сработал — описание сохранено.</p>
      )}
      {turn.status !== "success" && (
        <p className="notice">
          {turn.status === "skipped"
            ? "Ход пропущен."
            : reasons[turn.reason || ""] || "Ошибка генерации."}{" "}
          {turn.imageId
            ? "Передана предыдущая картинка."
            : "Следующий игрок начинает с новой идеи."}
        </p>
      )}
      {turn.imageId ? (
        <img
          className="reveal-image"
          src={`/api/images/${turn.imageId}`}
          alt={`Результат хода ${turn.round}`}
        />
      ) : (
        <div className="missing-image">
          ☁️ <span>Картинка не появилась</span>
        </div>
      )}
    </article>
  );
}
function App() {
  const [state, setState] = useState<State>(),
    [code, setCode] = useState(""),
    [booting, setBooting] = useState(true),
    [connected, setConnected] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [help, setHelp] = useState(false),
    [leaveDialog, setLeaveDialog] = useState(false),
    [copied, setCopied] = useState<"code" | "link">(),
    [pendingRound, setPendingRound] = useState<string>(),
    [chainSelection, setChainSelection] = useState<{
      matchId: string;
      cursor: number;
      index: number;
    }>(),
    [mode, setMode] = useState<"create" | "join">(
      new URLSearchParams(location.search).has("room") ? "join" : "create",
    );
  const [nickname, setNickname] = useState(
      localStorage.getItem("ng_nickname") || "",
    ),
    [admin, setAdmin] = useState(false),
    [roomName, setRoomName] = useState(""),
    [joinCode, setJoinCode] = useState(
      new URLSearchParams(location.search).get("room") || "",
    ),
    [avatar, setAvatar] = useState(0),
    [avatarImage, setAvatarImage] = useState<string>(),
    [invite, setInvite] = useState(""),
    [config, setConfig] = useState({ demo: false, requiresInvite: false }),
    [draftInput, setDraftInput] = useState({ key: "", value: "" }),
    [now, setNow] = useState(Date.now()),
    [clockOffset, setClockOffset] = useState(0);
  const latest = useRef<State | undefined>(undefined);
  const submissions = useRef(new Set<string>());
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  useEffect(() => {
    if (!help && !leaveDialog) return;
    const prior = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const items = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input, [tabindex="0"]',
        ) || [],
      );
    items()[0]?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setHelp(false);
        setLeaveDialog(false);
      }
      if (e.key === "Tab") {
        const all = items(),
          first = all[0],
          last = all.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      prior?.focus();
    };
  }, [help, leaveDialog]);
  const accept = (s: State) => {
    if (
      latest.current &&
      latest.current.code === s.code &&
      latest.current.version > s.version
    )
      return;
    latest.current = s;
    setState(s);
    setClockOffset(s.serverNow - Date.now());
  };
  useEffect(() => {
    void api("/config")
      .then((c) => {
        setConfig(c);
        setAvatarImage(c.avatarImage);
      })
      .catch(() =>
        setError(
          "Сервер недоступен. Обновите страницу через несколько секунд.",
        ),
      );
    const requested = new URLSearchParams(location.search).get("room");
    if (requested) {
      void api(`/rooms/${encodeURIComponent(requested)}/state`)
        .then((s: State) => {
          accept(s);
          setCode(s.code);
        })
        .catch(() => {})
        .finally(() => setBooting(false));
    } else setBooting(false);
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!code) return;
    const socket = io({ auth: { code }, withCredentials: true });
    socket.on("connect", () => {
      setConnected(true);
      setError("");
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", () => setConnected(false));
    socket.on("room:removed", (reason: string) => {
      reset();
      setError(reason);
    });
    socket.on("state:update", accept);
    return () => {
      socket.disconnect();
      setConnected(false);
    };
  }, [code]);
  const draftKey =
    state?.matchId && state?.roundId
      ? `ng_draft_${state.matchId}_${state.roundId}`
      : "";
  const draft =
    draftInput.key === draftKey
      ? draftInput.value
      : draftKey
        ? sessionStorage.getItem(draftKey) || ""
        : "";
  const submitting = !!state?.roundId && pendingRound === state.roundId;
  const savePhoto = async (image: string | null) => {
    setBusy(true);
    try {
      const result = await api("/avatar-profile", { avatarImage: image });
      setAvatarImage(result.avatarImage);
    } finally {
      setBusy(false);
    }
  };
  const enter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !nickname.trim()) return;
    setBusy(true);
    setError("");
    try {
      const s: State = await api(
        mode === "create"
          ? "/rooms"
          : `/rooms/${encodeURIComponent(joinCode.trim().toUpperCase())}/join`,
        {
          nickname,
          avatarId: avatar,
          ...(mode === "create" ? { name: roomName, invite } : {}),
        },
      );
      localStorage.setItem("ng_nickname", nickname);
      accept(s);
      setCode(s.code);
      history.replaceState(null, "", `/?room=${s.code}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const reset = () => {
    setCode("");
    setState(undefined);
    latest.current = undefined;
    history.replaceState(null, "", "/");
    setLeaveDialog(false);
    clearTimeout(copyTimer.current);
    setCopied(undefined);
  };
  const act = async (type: string, body: Record<string, unknown> = {}) => {
    if (!state || busy) return;
    setBusy(true);
    setError("");
    try {
      const s = await api(`/rooms/${state.code}/commands`, {
        type,
        commandId: commandId(),
        expectedVersion: state.version,
        ...body,
      });
      if (type === "leave") reset();
      else accept(s);
    } catch (e) {
      setError((e as Error).message);
      void api(`/rooms/${state.code}/state`)
        .then(accept)
        .catch(() => {});
    } finally {
      setBusy(false);
    }
  };
  const submitPrompt = async () => {
    const current = latest.current;
    const roundId = state?.roundId;
    if (
      !roundId ||
      current?.roundId !== roundId ||
      current.phase !== "WRITING" ||
      current.ownTask?.submitted ||
      !seconds ||
      !draft.trim() ||
      submissions.current.has(roundId)
    )
      return;
    submissions.current.add(roundId);
    setPendingRound(roundId);
    setError("");
    const roomPath = `/rooms/${current.code}`;
    const stillWaiting = () =>
      latest.current?.roundId === roundId &&
      latest.current.phase === "WRITING" &&
      !latest.current.ownTask?.submitted;
    try {
      const next: State = await api(`${roomPath}/commands`, {
        type: "submit",
        commandId: commandId(),
        matchId: current.matchId,
        roundId,
        prompt: draft,
      });
      if (latest.current?.code === current.code) accept(next);
    } catch (e) {
      if (stillWaiting()) {
        const next: State | undefined = await api(
          `${roomPath}/state`,
          undefined,
          2500,
        ).catch(() => undefined);
        if (next && latest.current?.code === current.code) accept(next);
      }
      if (stillWaiting()) {
        setError(
          e instanceof DOMException && e.name === "TimeoutError"
            ? "Сервер не ответил вовремя. Черновик сохранён, можно отправить снова."
            : `${(e as Error).message} Черновик сохранён.`,
        );
      }
    } finally {
      submissions.current.delete(roundId);
      setPendingRound((pending) => (pending === roundId ? undefined : pending));
    }
  };
  const share = async (kind: "code" | "link") => {
    if (!state) return;
    const value =
      kind === "code" ? state.code : `${location.origin}/?room=${state.code}`;
    if (await copyText(value)) {
      clearTimeout(copyTimer.current);
      setCopied(kind);
      copyTimer.current = setTimeout(() => setCopied(undefined), 2000);
    } else {
      window.prompt(
        kind === "code"
          ? "Скопируйте код комнаты"
          : "Скопируйте ссылку-приглашение",
        value,
      );
    }
  };
  const host = state?.selfId === state?.hostId,
    playing = state && ["WRITING", "GENERATING"].includes(state.phase),
    seconds = Math.max(
      0,
      Math.ceil(((state?.deadlineAt || 0) - now - clockOffset) / 1000),
    );
  const reveal = state?.reveal;
  const chain = reveal?.chains.find(
    ({ index }) =>
      index ===
      (chainSelection?.matchId === state?.matchId &&
      chainSelection?.cursor === reveal.chain
        ? chainSelection?.index
        : reveal.chain),
  );
  const chainComplete = !!chain && chain.turns.length === state?.roundCount;
  return (
    <>
      <div className="sky" aria-hidden="true">
        <span>✦</span>
        <span>✧</span>
        <span>✦</span>
        <span>·</span>
        <span>✧</span>
        <span>✦</span>
        <CloudBank className="sky-clouds sky-clouds-left" />
        <CloudBank className="sky-clouds sky-clouds-right" />
      </div>
      <div className="app" data-room-theme={state?.theme}>
        <header className="header">
          <a
            className="brand"
            href="/"
            onClick={(e) => {
              if (state) {
                e.preventDefault();
                setLeaveDialog(true);
              }
            }}
          >
            <Robot />
            <div>
              <span className="wordmark">
                Нейро<span>Гартик</span>
                <i>✦</i>
              </span>
              <span className="slogan">Буга-буга, алё-люну! ✨</span>
            </div>
          </a>
          <div className="header-actions">
            {!admin && (
              <button className="secondary" onClick={() => setAdmin(true)}>
                Админ-панель
              </button>
            )}
            {(state?.demo || config.demo) && (
              <span className="demo-tag">Демо · без AI-расходов</span>
            )}
            <button
              className="icon-button"
              aria-label="Как играть"
              onClick={() => setHelp(true)}
            >
              ?
            </button>
            {state && (
              <button
                className="icon-button"
                aria-label="Выйти из комнаты"
                onClick={() => setLeaveDialog(true)}
              >
                ↗
              </button>
            )}
          </div>
        </header>
        {error && (
          <div className="error" role="alert">
            <span>{error}</span>
            <button aria-label="Закрыть сообщение" onClick={() => setError("")}>
              ×
            </button>
          </div>
        )}
        {booting ? (
          <div className="loading panel">Восстанавливаем комнату…</div>
        ) : admin ? (
          <AdminPanel
            currentRoom={state?.code}
            api={api}
            close={() => setAdmin(false)}
          />
        ) : !state ? (
          <main className="landing">
            <section className="hero">
              <span className="eyebrow">ИСПОРЧЕННЫЙ ТЕЛЕФОН × НЕЙРОСЕТЬ</span>
              <h1>
                Твоя идея.
                <br />
                Её <span>нейрохаос.</span>
              </h1>
              <p className="hero-copy">
                Придумывайте, описывайте, удивляйтесь.
                <br />
                Один круг друзей — десятки неожиданных превращений.
              </p>
              <img
                className="hero-art"
                src="/images/space-cat.webp"
                width={1200}
                height={600}
                alt="Кот-космонавт машет лапой. Рядом Земля и лунная поверхность."
              />
              <div className="facts">
                <span>👥 3–8 друзей</span>
                <span>✧ Без регистрации</span>
                <span>∞ Без победителей</span>
              </div>
            </section>
            <section className="entry panel">
              <div className="tabs">
                <button
                  className={mode === "create" ? "active" : ""}
                  onClick={() => setMode("create")}
                >
                  <RoomIcon name="gamepad" /> Создать комнату
                </button>
                <button
                  className={mode === "join" ? "active" : ""}
                  onClick={() => setMode("join")}
                >
                  <RoomIcon name="link" /> Присоединиться
                </button>
              </div>
              <h2>{mode === "create" ? "Новая комната" : "Тебя уже ждут!"}</h2>
              <p className="muted">
                {mode === "create"
                  ? "Введи ник и выбери аватар."
                  : "Введи код от друга и выбирай персонажа."}
              </p>
              <form onSubmit={enter}>
                <label>
                  Твой никнейм
                  <input
                    autoComplete="nickname"
                    required
                    maxLength={24}
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="Как тебя зовут?"
                  />
                </label>
                <fieldset>
                  <legend>Выбери аватар</legend>
                  <div className="avatar-picker">
                    {avatars.map((a, i) => (
                      <button
                        type="button"
                        key={a}
                        aria-label={`Аватар ${i + 1}: ${a}`}
                        aria-pressed={!avatarImage && avatar === i}
                        className={
                          !avatarImage && avatar === i ? "selected" : ""
                        }
                        disabled={busy}
                        onClick={() => {
                          setAvatar(i);
                          if (avatarImage)
                            void savePhoto(null).catch((e) =>
                              setError(e.message),
                            );
                        }}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                  {avatarImage && (
                    <img
                      className="custom-avatar"
                      src={avatarImage}
                      alt="Ваш выбранный аватар"
                    />
                  )}
                  <AvatarEditor onSave={savePhoto} />
                </fieldset>
                {mode === "create" ? (
                  <>
                    <label>
                      Название комнаты{" "}
                      <span className="optional">необязательно</span>
                      <input
                        maxLength={60}
                        placeholder="Например, вечер странных идей"
                        value={roomName}
                        onChange={(e) => setRoomName(e.target.value)}
                      />
                    </label>
                    {config.requiresInvite && (
                      <label>
                        Секрет создания комнаты
                        <input
                          type="password"
                          required
                          value={invite}
                          onChange={(e) => setInvite(e.target.value)}
                        />
                      </label>
                    )}
                  </>
                ) : (
                  <label>
                    Код комнаты
                    <input
                      className="code-input"
                      autoComplete="off"
                      required
                      minLength={6}
                      maxLength={6}
                      value={joinCode}
                      placeholder="A1B2C3"
                      onChange={(e) =>
                        setJoinCode(e.target.value.toUpperCase())
                      }
                    />
                  </label>
                )}
                <button className="primary" disabled={busy || !nickname.trim()}>
                  <RoomIcon name={mode === "create" ? "gamepad" : "link"} />
                  {busy
                    ? "Подключаемся…"
                    : mode === "create"
                      ? "Создать комнату →"
                      : "Войти в игру →"}
                </button>
              </form>
              <p className="privacy">
                Играя, не указывай личные данные. В режиме AI тексты передаются
                внешним провайдерам. История хранится до 48 часов после игры.
              </p>
            </section>
            <section className="how">
              <div>
                <span>
                  <RoomIcon name="sparkles" />
                </span>
                <h3>Придумай</h3>
                <p>Любую сцену. Нейронка превратит её в картинку.</p>
              </div>
              <div>
                <span>
                  <RoomIcon name="link" />
                </span>
                <h3>Передай дальше</h3>
                <p>Друг опишет картинку, а нейрохаос изменит детали.</p>
              </div>
              <div>
                <span>
                  <RoomIcon name="people" />
                </span>
                <h3>Раскройте историю</h3>
                <p>Посмотрите вместе, куда завела исходная идея.</p>
              </div>
            </section>
          </main>
        ) : (
          <>
            {!connected && (
              <div className="connection" role="status">
                ◌ Восстанавливаем соединение. Прогресс сохранён, серверный
                таймер продолжает идти.{" "}
                <button onClick={() => location.reload()}>
                  Переподключиться
                </button>
              </div>
            )}
            <main
              className={`game-layout ${state.phase === "LOBBY" ? "lobby-layout" : ""}`}
            >
              <aside className="players panel">
                <div className="room-heading">
                  <span className="eyebrow">ТВОЯ КОМНАТА</span>
                  <h2>{state.name}</h2>
                  <button
                    className="room-code"
                    onClick={() => void share("code")}
                    title="Скопировать код комнаты"
                    aria-label={
                      copied === "code"
                        ? "Код скопирован"
                        : `Скопировать код комнаты ${state.code}`
                    }
                  >
                    {state.code}
                    <span className="room-code-icon" aria-hidden="true">
                      {copied === "code" ? "✓" : "⧉"}
                    </span>
                  </button>
                  {state.phase === "LOBBY" && (
                    <button
                      className="secondary lobby-invite"
                      onClick={() => void share("link")}
                    >
                      <RoomIcon name="link" />
                      {copied === "link"
                        ? "Приглашение скопировано ✓"
                        : "Скопировать приглашение"}
                    </button>
                  )}
                </div>
                {state.phase === "LOBBY" && (
                  <details className="room-avatar-editor">
                    <summary>Изменить свой аватар</summary>
                    <AvatarEditor
                      onSave={async (image) => {
                        const next = await api(
                          "/rooms/" + state.code + "/avatar",
                          { avatarImage: image },
                        );
                        if (latest.current?.code === next.code) accept(next);
                        setAvatarImage(
                          next.players.find(
                            (p: State["players"][number]) =>
                              p.id === next.selfId,
                          )?.avatarImage,
                        );
                      }}
                    />
                  </details>
                )}
                <div className="player-title">
                  <h3>
                    <RoomIcon name="people" /> Игроки
                  </h3>
                  <span>{state.players.length} / 8</span>
                </div>
                <ul>
                  {state.players.map((p) => {
                    const explaining =
                      state.phase === "WRITING" &&
                      state.phraseGame?.speaker === p.id;
                    return (
                      <li
                        key={p.id}
                        className={`${p.id === state.selfId ? "self" : ""} ${!state.phraseGame && p.submitted ? "ready" : ""}`}
                      >
                        <PlayerAvatar player={p} />
                        <div className="player-name">
                          <strong>
                            {p.nickname}
                            {p.id === state.selfId && <small> · ты</small>}
                          </strong>
                          <span>
                            {explaining
                              ? state.phraseGame?.pending
                                ? "Создаёт картинку"
                                : "Объясняет фразу"
                              : p.id === state.hostId
                                ? "♛ Ведущий"
                                : p.bot
                                  ? "Демо-бот"
                                  : !p.connected
                                    ? "Не в сети"
                                    : p.submitted
                                      ? "Промпт принят"
                                      : "В игре"}
                          </span>
                        </div>
                        <span
                          className="player-status"
                          aria-label={
                            explaining
                              ? "Объясняющий"
                              : !state.phraseGame && p.submitted
                                ? "Готов"
                                : p.connected
                                  ? "На связи"
                                  : "Не в сети"
                          }
                        >
                          {explaining ? (
                            <RoomIcon name="picture" />
                          ) : !state.phraseGame && p.submitted ? (
                            "✓"
                          ) : p.connected ? (
                            "·"
                          ) : (
                            "○"
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {state.phraseGame ? null : playing ? (
                  <div className="progress-card">
                    <div>
                      <span>Отправили промпт</span>
                      <b>
                        {state.submittedCount} из {state.players.length}
                      </b>
                    </div>
                    <div className="segments">
                      {state.players.map((p, i) => (
                        <span
                          key={p.id}
                          className={i < state.submittedCount ? "filled" : ""}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="sidebar-note">
                    ✦{" "}
                    {state.players.length < 3
                      ? "Пригласи ещё друзей — нужно хотя бы трое."
                      : "Каждый получит каждую цепочку ровно один раз."}
                  </div>
                )}
                {state.phase === "LOBBY" && (
                  <figure className="lobby-mascot">
                    <figcaption>
                      {host
                        ? "Настрой игру под свою компанию!"
                        : "Собираемся играть!"}
                    </figcaption>
                    <Robot large />
                    <span className="mascot-spark" aria-hidden="true">
                      ✦
                    </span>
                    <CloudBank className="mascot-clouds" />
                  </figure>
                )}
              </aside>
              {state.phase === "LOBBY" ? (
                <section className="lobby-main panel">
                  <div className="section-top">
                    <h1>
                      <RoomIcon name="gamepad" /> Настройки игры
                    </h1>
                    <span className="tag">Лобби</span>
                  </div>
                  <RoomOptionsPanel
                    value={{ ...defaultSettings, ...state.settings }}
                    disabled={!host || !connected}
                    onChange={(settings) => void act("settings", settings)}
                  />
                  <div className="lobby-bottom">
                    <span>
                      <b>{state.players.length}</b>{" "}
                      {countLabel(
                        state.players.length,
                        "игрок",
                        "игрока",
                        "игроков",
                      )}{" "}
                      <span>→</span> <b>{state.players.length}</b>{" "}
                      {countLabel(
                        state.players.length,
                        "раунд",
                        "раунда",
                        "раундов",
                      )}
                    </span>
                    {host && state.demo && (
                      <button
                        className="secondary"
                        disabled={
                          busy || !connected || state.players.length >= 8
                        }
                        onClick={() => void act("addBot")}
                      >
                        Добавить бота
                      </button>
                    )}
                    {host ? (
                      <button
                        className="primary"
                        disabled={
                          state.players.length < 3 || busy || !connected
                        }
                        onClick={() => void act("start")}
                      >
                        <RoomIcon name="play" /> Начать игру{" "}
                        <span aria-hidden="true">→</span>
                      </button>
                    ) : (
                      <p className="muted">Ждём, когда ведущий начнёт игру…</p>
                    )}
                  </div>
                  <p className="fineprint">
                    {state.settings.gameMode === "phrases"
                      ? "Каждый один раз объясняет фразу картинками. Остальные угадывают до первого верного ответа или конца таймера."
                      : "Опиши картинку → передай дальше → раскройте все превращения вместе. Здесь нет очков — только ваша история."}
                  </p>
                </section>
              ) : state.pausedAt !== undefined ? (
                <section className="panel phrase-panel">
                  <h1>Игра на паузе</h1>
                  <p>Администратор может продолжить раунд.</p>
                </section>
              ) : state.phraseGame ? (
                <section className="panel phrase-panel">
                  <h1>
                    {state.phase === "FINISHED"
                      ? "Итоги игры"
                      : "Раунд " +
                        state.roundNumber +
                        " из " +
                        state.roundCount}
                  </h1>
                  {state.phase === "WRITING" && (
                    <>
                      <p>
                        Объясняет{" "}
                        <strong>
                          {
                            state.players.find(
                              (p) => p.id === state.phraseGame!.speaker,
                            )?.nickname
                          }
                        </strong>{" "}
                        · {seconds} с
                      </p>
                      <p>Картинки: {state.phraseGame.images.length} / 4</p>
                      {state.phraseGame.phrase && (
                        <h2>{state.phraseGame.phrase}</h2>
                      )}
                      <div className="phrase-images">
                        {state.phraseGame.images.map((id) => (
                          <img
                            key={id}
                            src={"/api/images/" + id}
                            alt="Подсказка объясняющего"
                          />
                        ))}
                      </div>
                      <form
                        key={state.roundId}
                        onSubmit={(e) => {
                          e.preventDefault();
                          const input = e.currentTarget.elements.namedItem(
                            "answer",
                          ) as HTMLInputElement;
                          void act(
                            state.selfId === state.phraseGame!.speaker
                              ? "submit"
                              : "guess",
                            {
                              matchId: state.matchId,
                              roundId: state.roundId,
                              prompt: input.value,
                            },
                          );
                          input.value = "";
                        }}
                      >
                        <label>
                          {state.selfId === state.phraseGame.speaker
                            ? "Опишите картинку для остальных"
                            : "Ваша догадка"}{" "}
                          <input
                            required
                            maxLength={300}
                            name="answer"
                            autoComplete="off"
                          />
                        </label>
                        <button
                          className="primary"
                          disabled={
                            !connected ||
                            busy ||
                            (state.selfId === state.phraseGame.speaker &&
                              (state.phraseGame.pending ||
                                state.phraseGame.images.length >= 4))
                          }
                        >
                          {state.selfId === state.phraseGame.speaker
                            ? state.phraseGame.pending
                              ? "Генерация…"
                              : "Создать картинку"
                            : "Угадать"}
                        </button>
                      </form>
                    </>
                  )}
                  {state.phraseGame.history.map((h, i) => (
                    <div key={i}>
                      <h3>
                        Раунд {i + 1} · {h.phrase}
                      </h3>
                      <p>
                        {h.winner
                          ? "Угадал игрок " +
                            state.players.find((p) => p.id === h.winner)
                              ?.nickname
                          : "Время вышло"}
                      </p>
                      <div className="phrase-images">
                        {h.images.map((id) => (
                          <img
                            key={id}
                            src={"/api/images/" + id}
                            alt="Подсказка раунда"
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                  {state.phase === "FINISHED" && host && (
                    <button
                      className="primary"
                      onClick={() => void act("return")}
                    >
                      Вернуться в лобби
                    </button>
                  )}
                </section>
              ) : playing ? (
                <>
                  <section
                    className={`play-main panel ${["classic", "phrases"].includes(state.settings.gameMode || "") ? "classic-round" : ""}`}
                  >
                    <div className="round-bar">
                      <span className="round-pill">
                        {state.ownTask?.phrase ? "Попытка" : "Раунд"}{" "}
                        {state.roundNumber} <span>из {state.roundCount}</span>
                      </span>
                      <span
                        className={`clock ${seconds > 0 && seconds <= 10 && state.phase === "WRITING" ? "urgent" : ""}`}
                        aria-label="Осталось времени"
                      >
                        ◷{" "}
                        {state.phase === "GENERATING"
                          ? "Генерация"
                          : `${Math.floor(seconds / 60)
                              .toString()
                              .padStart(
                                2,
                                "0",
                              )}:${(seconds % 60).toString().padStart(2, "0")}`}
                      </span>
                    </div>
                    {!["classic", "phrases"].includes(
                      state.settings.gameMode || "",
                    ) && (
                      <div className="chaos-banner">
                        <span className="brain">
                          {state.chaos!.level === 0 ? "🧠" : "🔥"}
                        </span>
                        <div>
                          <div className="chaos-title">
                            <strong>Уровень нейрохаоса</strong>
                            <b>{state.chaos!.level}%</b>
                          </div>
                          <div className="chaos-track">
                            <span style={{ width: `${state.chaos!.level}%` }} />
                          </div>
                          <p>{state.chaos!.label}</p>
                        </div>
                      </div>
                    )}
                    <ModifierCard state={state} inline />
                    <div className="task-heading">
                      <h1>
                        {state.ownTask?.phrase
                          ? "«" + state.ownTask.phrase + "»"
                          : state.phase === "GENERATING"
                            ? "Нейронка колдует…"
                            : state.ownTask?.submitted
                              ? "Промпт принят!"
                              : state.ownTask?.kind === "describe"
                                ? "Опиши картинку"
                                : state.ownTask?.kind === "recovery"
                                  ? "Начни новую идею"
                                  : "Придумай что-нибудь!"}
                      </h1>
                      <p>
                        {state.ownTask?.phrase
                          ? state.ownTask.submitted
                            ? "Промпт принят. Ждём окончания попытки."
                            : "Опиши сцену, которая передаст смысл твоей фразы."
                          : state.phase === "GENERATING"
                            ? `Готово картинок: ${state.resolvedCount} из ${state.players.length}. Совсем скоро передадим их дальше.`
                            : state.ownTask?.submitted
                              ? "Твоя идея уже в пути. Пока ждём остальных."
                              : state.ownTask?.kind === "describe"
                                ? "Что здесь происходит? Опиши так, чтобы нейронка смогла это нарисовать."
                                : state.ownTask?.kind === "recovery"
                                  ? "Предыдущая картинка не появилась. Помоги цепочке продолжиться."
                                  : "Любая сцена, которую можно представить. Дальше начнётся самое интересное."}
                      </p>
                    </div>
                    <div
                      className={`picture-frame ${state.phase === "GENERATING" ? "generating" : ""}`}
                    >
                      {state.phase === "GENERATING" ? (
                        <div className="waiting-art">
                          <Robot large />
                          <div className="loader">
                            <i />
                            <i />
                            <i />
                          </div>
                          <span>Смешиваем идеи и немного магии</span>
                        </div>
                      ) : state.ownTask?.inputImageId ? (
                        <img
                          src={`/api/images/${state.ownTask.inputImageId}`}
                          alt="Картинка для твоего описания"
                        />
                      ) : (
                        <div className="initial-art">
                          <Robot large />
                          <span>
                            Каждая странная история
                            <br />
                            начинается с одной идеи ✦
                          </span>
                        </div>
                      )}
                    </div>
                    {state.phase === "WRITING" && (
                      <form
                        className="prompt-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void submitPrompt();
                        }}
                      >
                        <label className="sr-only" htmlFor="prompt">
                          Твой промпт
                        </label>
                        <div
                          className={`textarea-wrap ${state.ownTask?.submitted ? "accepted" : ""}`}
                        >
                          <textarea
                            id="prompt"
                            placeholder="Напиши свой промпт…"
                            disabled={state.ownTask?.submitted || submitting}
                            value={
                              state.ownTask?.submitted
                                ? state.ownTask.ownSubmittedPrompt || ""
                                : draft
                            }
                            onChange={(e) => {
                              const v = [...e.target.value]
                                .slice(0, 300)
                                .join("");
                              setDraftInput({ key: draftKey, value: v });
                              sessionStorage.setItem(draftKey, v);
                            }}
                          />
                          <span>
                            {
                              [
                                ...(state.ownTask?.submitted
                                  ? state.ownTask.ownSubmittedPrompt || ""
                                  : draft),
                              ].length
                            }{" "}
                            / 300
                          </span>
                        </div>
                        <button
                          className={`primary submit ${state.ownTask?.submitted ? "accepted" : ""}`}
                          disabled={
                            state.ownTask?.submitted ||
                            submitting ||
                            !draft.trim() ||
                            seconds === 0
                          }
                        >
                          {state.ownTask?.submitted
                            ? "Промпт принят ✓"
                            : submitting
                              ? "Отправляем…"
                              : "✦ Отправить промпт →"}
                        </button>
                      </form>
                    )}
                    {state.demo && (
                      <p className="fineprint">
                        В деморежиме промпт задаёт цвет и детали тестовой
                        картинки с роботом.
                      </p>
                    )}
                  </section>
                  <ModifierCard state={state} />
                </>
              ) : ["REVEAL", "FINISHED"].includes(state.phase) ? (
                <section className="reveal-main panel">
                  <div className="section-top">
                    <span className="eyebrow">ВОТ КУДА НАС ЗАВЕЛО</span>
                    <span className="tag">
                      Цепочка {state.reveal!.chain + 1} / {state.roundCount}
                    </span>
                  </div>
                  <h1>
                    {state.phase === "FINISHED"
                      ? "Вот это нейрохаос!"
                      : "Раскрываем превращения"}
                  </h1>
                  <p className="muted">
                    {host
                      ? "Открывай ходы по одному — все смотрят вместе."
                      : "Ведущий открывает историю. Все видят одни и те же ходы."}
                  </p>
                  <div
                    className="chain-tabs"
                    role="group"
                    aria-label="Выбор цепочки"
                  >
                    {reveal!.chains.map(({ index }) => (
                      <button
                        key={index}
                        className="secondary"
                        aria-pressed={chain?.index === index}
                        onClick={() =>
                          setChainSelection({
                            matchId: state.matchId!,
                            cursor: reveal!.chain,
                            index,
                          })
                        }
                      >
                        Цепочка {index + 1}
                      </button>
                    ))}
                  </div>
                  {chain && (
                    <section key={chain.index} className="chain">
                      <div className="chain-heading">
                        <h2>
                          {chain.phrase
                            ? "«" + chain.phrase + "»"
                            : "✦ Цепочка " + (chain.index + 1)}
                        </h2>
                        {chainComplete &&
                          chain.turns.some(({ imageId }) => imageId) && (
                            <a
                              className="secondary"
                              download
                              href={`/api/rooms/${state.code}/matches/${state.matchId}/chains/${chain.index}/gif`}
                            >
                              Скачать GIF
                            </a>
                          )}
                      </div>
                      <div className="reveal-steps">
                        {chain.turns.map((t) => (
                          <RevealCard key={t.id} turn={t} />
                        ))}
                      </div>
                      {chainComplete &&
                        chain.turns[0].imageId &&
                        chain.turns.at(-1)!.imageId && (
                          <div className="comparison">
                            <figure>
                              <img
                                src={`/api/images/${chain.turns[0].imageId}`}
                                alt="Начало цепочки"
                              />
                              <figcaption>Как всё начиналось</figcaption>
                            </figure>
                            <span>→</span>
                            <figure>
                              <img
                                src={`/api/images/${chain.turns.at(-1)!.imageId}`}
                                alt="Конец цепочки"
                              />
                              <figcaption>К чему пришли</figcaption>
                            </figure>
                          </div>
                        )}
                    </section>
                  )}
                  <div className="reveal-controls">
                    {host ? (
                      <button
                        className="primary"
                        disabled={busy || !connected}
                        onClick={() =>
                          void act(
                            state.phase === "FINISHED"
                              ? "return"
                              : state.reveal!.step === state.roundCount! - 1
                                ? "nextChain"
                                : "next",
                          )
                        }
                      >
                        {state.phase === "FINISHED"
                          ? "Ещё партию? В лобби ↗"
                          : state.reveal!.step === state.roundCount! - 1
                            ? "Следующая цепочка →"
                            : "Следующий ход →"}
                      </button>
                    ) : (
                      <span>
                        ✦{" "}
                        {state.phase === "FINISHED"
                          ? "Ведущий может вернуть всех в лобби"
                          : "Ждём следующий ход от ведущего"}
                      </span>
                    )}
                  </div>
                </section>
              ) : (
                <section className="closed panel">
                  <Robot large />
                  <h1>Комната закрыта</h1>
                  <p>
                    {state.closedReason === "room_empty"
                      ? "Комната закрылась автоматически, потому что все игроки отключились."
                      : "Эту историю закончили. Следующая может быть ещё страннее."}
                  </p>
                  <button className="primary" onClick={reset}>
                    На главную
                  </button>
                </section>
              )}
            </main>
          </>
        )}
      </div>
      {help && (
        <div className="modal-backdrop" onClick={() => setHelp(false)}>
          <section
            className="modal panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close icon-button"
              onClick={() => setHelp(false)}
              aria-label="Закрыть правила"
            >
              ×
            </button>
            <h2 id="help-title">Как это работает?</h2>
            <ol>
              <li>Соберите от 3 до 8 друзей в одной комнате.</li>
              <li>Придумайте сцену. Нейронка нарисует её и передаст дальше.</li>
              <li>
                Описывайте полученные картинки. Хаос будет менять ваши промпты.
              </li>
              <li>
                В финале ведущий раскроет все цепочки. Сравните начало и конец!
              </li>
            </ol>
            <p>
              Не успел? Первый ход получит безопасную идею автоматически. В
              остальных раундах картинка просто пойдёт дальше.
            </p>
            <p className="muted">
              Не вводите личные данные. В AI-режиме промпты передаются Tokvian и
              Groq (либо настроенным провайдерам). Не просите запрещённый
              контент; отказы будут скрыты. Матчи хранятся временно, до 48 часов
              после завершения.
            </p>
            <button className="primary" onClick={() => setHelp(false)}>
              Всё понятно ✦
            </button>
          </section>
        </div>
      )}
      {leaveDialog && (
        <div className="modal-backdrop">
          <section
            className="modal panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-title"
          >
            <h2 id="leave-title">Выйти из комнаты?</h2>
            <p>
              Ты покинешь своё место. Если игра идёт, твои следующие ходы будут
              пропущены.
            </p>
            <div className="dialog-actions">
              <button
                className="secondary"
                onClick={() => setLeaveDialog(false)}
              >
                Остаться
              </button>
              <button
                className="primary"
                disabled={busy}
                onClick={() => void act("leave")}
              >
                Выйти
              </button>
            </div>
            {host && (
              <button
                className="danger-link"
                disabled={busy}
                onClick={() => {
                  setLeaveDialog(false);
                  void act("abort");
                }}
              >
                Завершить комнату для всех
              </button>
            )}
          </section>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
