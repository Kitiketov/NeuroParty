import { AdminPanel } from "./admin.js";
import { useEffect, useState, useRef, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import type { State } from "../../shared/types.js";
import { commandId } from "./command-id.js";
import { EntryScreen } from "./entry-screen.js";
import { LeaveDialog, RulesDialog } from "./game-dialogs.js";
import { GameHeader } from "./game-header.js";
import { GameBackdrop, GameButton, GameNotice, RobotArt } from "./game-ui.js";
import { LobbyScreen } from "./lobby-screen.js";
import { PhraseScreen } from "./phrase-screen.js";
import { PlayersPanel } from "./players-panel.js";
import { RevealScreen } from "./reveal-screen.js";
import { RoundScreen } from "./round-screen.js";
import "@fontsource/nunito/cyrillic-600.css";
import "@fontsource/nunito/cyrillic-700.css";
import "@fontsource/nunito/cyrillic-800.css";
import "@fontsource/nunito/cyrillic-900.css";
import "@fontsource/nunito/latin-600.css";
import "@fontsource/nunito/latin-700.css";
import "@fontsource/nunito/latin-800.css";
import "@fontsource/nunito/latin-900.css";
import "./style.css";
import "./game-interface.css";
import "./game-support.css";

async function api(path: string, body?: unknown, timeout = 8000) {
  const binary = body instanceof Blob;
  const signal = AbortSignal.timeout(timeout);
  const res = await fetch(`/api${path}`, {
    method: body ? "POST" : "GET",
    headers: body
      ? {
          "Content-Type": binary
            ? "application/octet-stream"
            : "application/json",
        }
      : undefined,
    body: binary ? body : body ? JSON.stringify(body) : undefined,
    signal,
  }).catch((error) => {
    if (!binary) throw error;
    throw new Error(
      signal.aborted
        ? "Сервер не подтвердил загрузку вовремя. Если задание ещё в очереди, попробуйте снова."
        : "Не удалось отправить файл. Проверьте подключение и попробуйте снова.",
    );
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    if (typeof data?.error === "string" && data.error)
      throw new Error(data.error);
    throw new Error(
      binary
        ? `Сервер отклонил загрузку (HTTP ${res.status}).`
        : "Не удалось связаться с сервером",
    );
  }
  return res.json();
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
    [failedRound, setFailedRound] = useState<string>(),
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
  const enter = async (e: FormEvent) => {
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
      return true;
    } catch (e) {
      setError((e as Error).message);
      void api(`/rooms/${state.code}/state`)
        .then(accept)
        .catch(() => {});
      return false;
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
    setFailedRound(undefined);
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
        setFailedRound(roundId);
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
  const inviteUrl = state
    ? new URL(`/?${new URLSearchParams({ room: state.code })}`, location.origin)
        .href
    : "";
  const share = async (kind: "code" | "link") => {
    if (!state) return;
    const value = kind === "code" ? state.code : inviteUrl;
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
  const retryPrompt = Boolean(
    error && state?.roundId && failedRound === state.roundId,
  );
  const scene = !state
    ? "home"
    : state.phase === "LOBBY"
      ? "lobby"
      : state.phase === "REVEAL"
        ? "reveal"
        : state.phase === "FINISHED"
          ? "finish"
          : "room";
  const updateDraft = (value: string) => {
    setDraftInput({ key: draftKey, value });
    if (draftKey) sessionStorage.setItem(draftKey, value);
  };
  const saveRoomAvatar = async (image: string | null) => {
    if (!state) return;
    const next: State = await api(`/rooms/${state.code}/avatar`, {
      avatarImage: image,
    });
    if (latest.current?.code !== next.code) return;
    accept(next);
    setAvatarImage(
      next.players.find((player) => player.id === next.selfId)?.avatarImage,
    );
  };
  const selectAvatar = (index: number) => {
    setAvatar(index);
    if (avatarImage)
      void savePhoto(null).catch((cause: Error) => setError(cause.message));
  };
  return (
    <>
      <div className="game-shell" data-room-theme={state?.theme}>
        <GameBackdrop scene={scene} />
        <div className="game-shell-content">
          <GameHeader
            inRoom={Boolean(state)}
            onHelp={() => setHelp(true)}
            onLeave={() => setLeaveDialog(true)}
          />
          {error && (
            <GameNotice
              alert
              title={retryPrompt ? "Не удалось отправить промпт" : undefined}
              action={
                <GameButton
                  aria-label="Закрыть сообщение"
                  onClick={() => setError("")}
                >
                  ×
                </GameButton>
              }
            >
              {error}
            </GameNotice>
          )}
          {booting ? (
            <GameNotice>Восстанавливаем комнату…</GameNotice>
          ) : admin ? (
            <AdminPanel
              currentRoom={state?.code}
              api={api}
              copyText={copyText}
              close={() => setAdmin(false)}
              onModeChange={(demo) =>
                setConfig((current) => ({ ...current, demo }))
              }
            />
          ) : !state ? (
            <EntryScreen
              mode={mode}
              onModeChange={setMode}
              nickname={nickname}
              onNicknameChange={setNickname}
              selectedAvatar={avatar}
              avatarImage={avatarImage}
              onSelectAvatar={selectAvatar}
              onSavePhoto={savePhoto}
              roomName={roomName}
              onRoomNameChange={setRoomName}
              roomCode={joinCode}
              onRoomCodeChange={setJoinCode}
              requireInvite={config.requiresInvite}
              invite={invite}
              onInviteChange={setInvite}
              busy={busy}
              onSubmit={enter}
            />
          ) : (
            <>
              {!connected && (
                <GameNotice
                  title="Восстанавливаем соединение"
                  action={
                    <GameButton onClick={() => location.reload()}>
                      Переподключиться
                    </GameButton>
                  }
                >
                  {state.phase === "WRITING" && !state.phraseGame
                    ? "Черновик сохранён. Таймер раунда продолжает идти."
                    : "Прогресс сохранён."}
                </GameNotice>
              )}
              <main
                className={`game-room-layout${state.phase === "LOBBY" ? " game-room-lobby" : ""}`}
              >
                {state.phase === "LOBBY" ? (
                  <LobbyScreen
                    room={state}
                    host={host}
                    connected={connected}
                    busy={busy}
                    onSettings={(settings) => void act("settings", settings)}
                    onStart={() => void act("start")}
                  />
                ) : state.pausedAt !== undefined ? (
                  <section className="game-primary game-panel game-empty-panel">
                    <h1>Игра на паузе</h1>
                    <p>Администратор может продолжить раунд.</p>
                  </section>
                ) : state.phraseGame ? (
                  <PhraseScreen
                    state={state}
                    seconds={seconds}
                    connected={connected}
                    busy={busy}
                    host={host}
                    act={act}
                  />
                ) : playing ? (
                  <RoundScreen
                    room={state}
                    seconds={seconds}
                    draft={draft}
                    submitting={submitting}
                    connected={connected}
                    retry={retryPrompt}
                    onDraftChange={updateDraft}
                    onSubmit={() => void submitPrompt()}
                  />
                ) : reveal ? (
                  <RevealScreen
                    room={state}
                    chain={chain}
                    host={host}
                    disabled={busy || !connected}
                    onSelectChain={(index) => {
                      if (state.matchId)
                        setChainSelection({
                          matchId: state.matchId,
                          cursor: reveal.chain,
                          index,
                        });
                    }}
                    onAdvance={(type) => void act(type)}
                  />
                ) : (
                  <section className="game-primary game-panel game-empty-panel">
                    <RobotArt />
                    <h1>Комната закрыта</h1>
                    <p>
                      {state.closedReason === "room_empty"
                        ? "Комната закрылась автоматически, потому что все игроки отключились."
                        : "Эту историю закончили. Следующая может быть ещё страннее."}
                    </p>
                    <GameButton tone="primary" onClick={reset}>
                      На главную
                    </GameButton>
                  </section>
                )}
                <PlayersPanel
                  room={state}
                  inviteUrl={inviteUrl}
                  copied={copied}
                  onShare={(kind) => void share(kind)}
                  onSaveAvatar={saveRoomAvatar}
                  onAddBot={
                    state.phase === "LOBBY" && host && state.demo
                      ? () => void act("addBot")
                      : undefined
                  }
                  addBotDisabled={
                    busy || !connected || state.players.length >= 8
                  }
                />
              </main>
            </>
          )}
        </div>
        {help && (
          <RulesDialog
            demo={state?.demo ?? config.demo}
            onClose={() => setHelp(false)}
            onAdmin={() => {
              setHelp(false);
              setAdmin(true);
            }}
          />
        )}
        {leaveDialog && (
          <LeaveDialog
            busy={busy}
            onClose={() => setLeaveDialog(false)}
            onLeave={() => void act("leave")}
            onAbort={
              host
                ? () => {
                    setLeaveDialog(false);
                    void act("abort");
                  }
                : undefined
            }
          />
        )}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
