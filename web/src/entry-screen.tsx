import type { FormEventHandler } from "react";
import { AvatarEditor } from "./avatar-editor.js";
import {
  gameAvatarNames,
  GameButton,
  PlayerAvatar,
  TextField,
} from "./game-ui.js";

type EntryMode = "create" | "join";

type EntryScreenProps = {
  mode: EntryMode;
  onModeChange: (mode: EntryMode) => void;
  nickname: string;
  onNicknameChange: (nickname: string) => void;
  selectedAvatar: number;
  avatarImage?: string;
  onSelectAvatar: (index: number) => void;
  onSavePhoto: (image: string | null) => Promise<void>;
  roomName: string;
  onRoomNameChange: (name: string) => void;
  roomCode: string;
  onRoomCodeChange: (code: string) => void;
  requireInvite: boolean;
  invite: string;
  onInviteChange: (invite: string) => void;
  busy: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
};

function AvatarPicker({
  selectedAvatar,
  avatarImage,
  onSelectAvatar,
  onSavePhoto,
  busy,
}: Pick<
  EntryScreenProps,
  "selectedAvatar" | "avatarImage" | "onSelectAvatar" | "onSavePhoto" | "busy"
>) {
  return (
    <fieldset className="entry-avatars">
      <legend>Твой аватар</legend>
      <div className="entry-avatar-options">
        {gameAvatarNames.map((name, index) => (
          <button
            type="button"
            key={name}
            aria-label={name}
            aria-pressed={!avatarImage && selectedAvatar === index}
            disabled={busy}
            onClick={() => onSelectAvatar(index)}
          >
            <PlayerAvatar player={{ avatarId: index }} />
          </button>
        ))}
        {avatarImage && (
          <span className="entry-avatar-custom" title="Твой загруженный аватар">
            <PlayerAvatar player={{ avatarId: selectedAvatar, avatarImage }} />
          </span>
        )}
      </div>
      <AvatarEditor onSave={onSavePhoto} />
    </fieldset>
  );
}

function RoomEntryForm(props: EntryScreenProps) {
  const create = props.mode === "create";
  return (
    <section className="entry-card game-panel" aria-labelledby="entry-title">
      <div className="entry-modes" role="group" aria-label="Вход в игру">
        <GameButton
          tone={create ? "primary" : "secondary"}
          aria-pressed={create}
          onClick={() => props.onModeChange("create")}
        >
          Создать комнату
        </GameButton>
        <GameButton
          tone={create ? "secondary" : "primary"}
          aria-pressed={!create}
          onClick={() => props.onModeChange("join")}
        >
          Присоединиться
        </GameButton>
      </div>
      <div className="entry-intro">
        <h2 id="entry-title">{create ? "Новая комната" : "Войти в комнату"}</h2>
        <p>
          {create
            ? "Выбери имя и аватар для игры с друзьями."
            : "Введи код от друга и выбери аватар."}
        </p>
      </div>
      <form className="entry-form" onSubmit={props.onSubmit}>
        <TextField
          label="Твой никнейм"
          autoComplete="nickname"
          required
          maxLength={24}
          value={props.nickname}
          onChange={(e) => props.onNicknameChange(e.target.value)}
        />
        <AvatarPicker {...props} />
        {create ? (
          <>
            <TextField
              label="Название комнаты · необязательно"
              maxLength={60}
              placeholder="Например, Лунная вечеринка"
              value={props.roomName}
              onChange={(e) => props.onRoomNameChange(e.target.value)}
            />
            {props.requireInvite && (
              <TextField
                label="Секрет создания комнаты"
                type="password"
                required
                value={props.invite}
                onChange={(e) => props.onInviteChange(e.target.value)}
              />
            )}
          </>
        ) : (
          <TextField
            label="Код комнаты"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            minLength={6}
            maxLength={6}
            value={props.roomCode}
            placeholder="A1B2C3"
            onChange={(e) =>
              props.onRoomCodeChange(e.target.value.toUpperCase())
            }
          />
        )}
        <GameButton
          tone="primary"
          type="submit"
          disabled={props.busy || !props.nickname.trim()}
        >
          {props.busy
            ? "Подключаемся…"
            : create
              ? "Создать комнату"
              : "Войти в игру"}
        </GameButton>
      </form>
      <p className="entry-privacy">
        В режиме AI тексты передаются внешним провайдерам.
        <br />
        История хранится до 48 часов после игры.
      </p>
    </section>
  );
}

export function EntryScreen(props: EntryScreenProps) {
  return (
    <main className="entry-layout">
      <section className="entry-hero">
        <h1>
          Твоя идея.
          <br />
          Её нейрохаос.
        </h1>
        <p>
          Придумай сцену. Нейросеть её нарисует, а друзья опишут картинку. В
          финале увидите, как изменилась идея.
        </p>
        <img
          className="entry-mascot"
          src="/images/v2/space-cat.webp"
          width={1352}
          height={901}
          alt="Кот-космонавт на Луне"
        />
      </section>
      <RoomEntryForm {...props} />
    </main>
  );
}
