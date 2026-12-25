import { useEffect, useRef, useState } from "react";
import {
  type GenerationMode,
  type GenerationSettingsView,
  type GenerationStage,
  type ManualGeneration,
  type ProviderKind,
  type ProviderView,
} from "../../shared/generation.js";
import { commandId } from "./command-id.js";
import { GameButton, GameNotice, TextField } from "./game-ui.js";

type AdminApi = (
  path: string,
  body?: unknown,
  timeout?: number,
) => Promise<any>;
type ProviderDraft = ProviderView & { apiKey?: string };
type SettingsDraft = GenerationSettingsView & {
  text: ProviderDraft[];
  image: ProviderDraft[];
};

const providerOptions = {
  mock: { title: "Заглушка", base: "", model: "" },
  openai: {
    title: "OpenAI-совместимый",
    base: "https://api.openai.com/v1",
    model: "",
  },
  tokvian: {
    title: "Tokvian",
    base: "https://tokvian.ru/v1",
    model: "qwen-image-3.0-pro",
  },
  groq: {
    title: "Groq",
    base: "https://api.groq.com/openai/v1",
    model: "openai/gpt-oss-120b",
  },
};

function providerDefaults(stage: GenerationStage, kind: ProviderKind) {
  const { title, base, model } = providerOptions[kind];
  return {
    name: title,
    kind,
    base,
    model,
    size: stage === "image" ? "1024x1024" : "",
    timeoutMs: stage === "image" ? 45_000 : 15_000,
    hasKey: false,
    apiKey: "",
  };
}

function ProviderList({
  stage,
  entries,
  demo,
  change,
}: {
  stage: GenerationStage;
  entries: ProviderDraft[];
  demo: boolean;
  change: (next: ProviderDraft[]) => void;
}) {
  const image = stage === "image";
  const kinds: ProviderKind[] = demo
    ? ["mock"]
    : image
      ? ["tokvian", "openai"]
      : ["groq", "openai"];
  const edit = (id: string, data: Partial<ProviderDraft>) =>
    change(
      entries.map((entry) => (entry.id === id ? { ...entry, ...data } : entry)),
    );
  const move = (index: number, offset: number) => {
    const next = [...entries];
    const [entry] = next.splice(index, 1);
    next.splice(index + offset, 0, entry);
    change(next);
  };
  return (
    <section className="admin-provider-list">
      <h3>{image ? "Изображения" : "Обработка промптов"}</h3>
      {entries.length === 0 && (
        <p>
          {image
            ? "Нет автоматических провайдеров."
            : "Без обработки используется исходный промпт."}
        </p>
      )}
      {entries.map((entry, index) => (
        <fieldset className="admin-provider" key={entry.id}>
          <legend>
            {index + 1}. {entry.name || "Провайдер"}
          </legend>
          <div className="admin-generation-fields">
            <TextField
              label="Название"
              required
              maxLength={60}
              value={entry.name}
              onChange={(event) => edit(entry.id, { name: event.target.value })}
            />
            <label className="game-field">
              <span>Тип API</span>
              <select
                value={entry.kind}
                onChange={(event) =>
                  edit(
                    entry.id,
                    providerDefaults(stage, event.target.value as ProviderKind),
                  )
                }
              >
                {kinds.map((kind) => (
                  <option key={kind} value={kind}>
                    {providerOptions[kind].title}
                  </option>
                ))}
              </select>
            </label>
            {entry.kind !== "mock" && (
              <>
                <TextField
                  label="Базовый адрес API"
                  type="url"
                  required
                  maxLength={512}
                  value={entry.base}
                  onChange={(event) =>
                    edit(entry.id, { base: event.target.value, hasKey: false })
                  }
                />
                <TextField
                  label="Модель"
                  required
                  maxLength={120}
                  value={entry.model}
                  onChange={(event) =>
                    edit(entry.id, { model: event.target.value })
                  }
                />
                <TextField
                  label="API-ключ"
                  type="password"
                  autoComplete="new-password"
                  maxLength={4096}
                  required={!entry.hasKey}
                  placeholder={entry.hasKey ? "Ключ сохранён" : undefined}
                  value={entry.apiKey ?? ""}
                  onChange={(event) =>
                    edit(entry.id, { apiKey: event.target.value })
                  }
                />
                {image && (
                  <TextField
                    label="Размер изображения"
                    required
                    maxLength={32}
                    value={entry.size}
                    onChange={(event) =>
                      edit(entry.id, { size: event.target.value })
                    }
                  />
                )}
              </>
            )}
            <TextField
              label="Таймаут, секунд"
              type="number"
              min={0.1}
              max={1000}
              step="any"
              required
              value={entry.timeoutMs ? entry.timeoutMs / 1000 : ""}
              onChange={(event) =>
                edit(entry.id, {
                  timeoutMs: Math.round(event.target.valueAsNumber * 1000) || 0,
                })
              }
            />
          </div>
          <div className="admin-actions">
            <GameButton
              aria-label={`Выше: ${entry.name}`}
              disabled={!index}
              onClick={() => move(index, -1)}
            >
              Выше
            </GameButton>
            <GameButton
              aria-label={`Ниже: ${entry.name}`}
              disabled={index === entries.length - 1}
              onClick={() => move(index, 1)}
            >
              Ниже
            </GameButton>
            <GameButton
              aria-label={`Удалить: ${entry.name}`}
              onClick={() => change(entries.filter((p) => p.id !== entry.id))}
            >
              Удалить
            </GameButton>
          </div>
        </fieldset>
      ))}
      <GameButton
        disabled={entries.length >= 8}
        onClick={() =>
          change([
            ...entries,
            { id: commandId(), ...providerDefaults(stage, kinds[0]) },
          ])
        }
      >
        {image
          ? "Добавить провайдера изображений"
          : "Добавить текстового провайдера"}
      </GameButton>
    </section>
  );
}

export function GenerationSettingsPanel({
  api,
  demo,
}: {
  api: AdminApi;
  demo: boolean;
}) {
  const [liveProfile, setLiveProfile] = useState(false);
  const editingDemo = demo && !liveProfile;
  return (
    <section
      className="admin-section admin-generation"
      aria-label="Настройки генерации"
    >
      <h2>Провайдеры генерации</h2>
      {demo && (
        <>
          <nav aria-label="Профиль генерации">
            <GameButton
              aria-pressed={editingDemo}
              onClick={() => setLiveProfile(false)}
            >
              Демо
            </GameButton>
            <GameButton
              aria-pressed={!editingDemo}
              onClick={() => setLiveProfile(true)}
            >
              Реальные провайдеры
            </GameButton>
          </nav>
          <p>
            {editingDemo
              ? "В демоиграх используются локальные заглушки."
              : "Этот список используется при DEMO_MODE=false. Сейчас демоигры продолжают работать на заглушках."}
          </p>
        </>
      )}
      <p>Порядок в списке задаёт, к кому обращаться следующим при ошибке.</p>
      <GenerationSettingsEditor
        key={String(editingDemo)}
        api={api}
        demo={editingDemo}
      />
    </section>
  );
}

function GenerationSettingsEditor({
  api,
  demo,
}: {
  api: AdminApi;
  demo: boolean;
}) {
  const endpoint = demo
    ? "/admin/generation"
    : "/admin/generation?profile=live";
  const [settings, setSettings] = useState<SettingsDraft>();
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const reload = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next: GenerationSettingsView = await api(endpoint);
      if (!demo && next.profile !== "live")
        throw new Error(
          "На этом сервере ещё недоступен профиль реальных провайдеров.",
        );
      setSettings(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void reload();
  }, [api, endpoint]);
  const change = (patch: Partial<SettingsDraft>) => {
    if (settings) setSettings({ ...settings, ...patch });
    setNotice("");
  };
  return (
    <>
      {error && <GameNotice alert>{error}</GameNotice>}
      {notice && <p role="status">{notice}</p>}
      {!settings ? (
        busy ? (
          <p role="status">Загружаем настройки…</p>
        ) : (
          <GameButton onClick={() => void reload()}>
            Повторить загрузку
          </GameButton>
        )
      ) : (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setNotice("");
            setError("");
            try {
              setSettings(await api(endpoint, settings));
              setNotice("Настройки сохранены");
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset className="admin-generation-settings" disabled={busy}>
            <label className="game-field">
              <span>Режим изображений</span>
              <select
                value={settings.mode}
                onChange={(event) =>
                  change({ mode: event.target.value as GenerationMode })
                }
              >
                <option value="fallback">Вручную при сбое</option>
                <option value="manual">Все изображения вручную</option>
                <option value="auto">Только автоматически</option>
              </select>
            </label>
            <div className="admin-generation-columns">
              <ProviderList
                stage="image"
                entries={settings.image}
                demo={demo}
                change={(image) => change({ image })}
              />
              <ProviderList
                stage="text"
                entries={settings.text}
                demo={demo}
                change={(text) => change({ text })}
              />
            </div>
            <div className="admin-actions">
              <GameButton type="submit" tone="primary">
                {busy ? "Сохраняем…" : "Сохранить настройки"}
              </GameButton>
              <GameButton onClick={() => void reload()}>
                Загрузить сохранённые
              </GameButton>
            </div>
          </fieldset>
        </form>
      )}
    </>
  );
}

const imageFormats = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};
const imageAccept = Object.keys(imageFormats).join(",");

function ManualTask({
  task,
  api,
  copyText,
  refresh,
}: {
  task: ManualGeneration;
  api: AdminApi;
  copyText: (value: string) => Promise<boolean>;
  refresh: () => Promise<void>;
}) {
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);
  const dragDepth = useRef(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const link = "/admin/generation/" + task.roomCode + "/" + task.id;
  const selectImage = (image?: File) => {
    if (busy) return;
    if (
      !image ||
      !(image.type
        ? Object.hasOwn(imageFormats, image.type)
        : /\.(png|jpe?g|webp)$/i.test(image.name))
    ) {
      setError("Добавьте изображение в формате PNG, JPEG или WebP");
      return;
    }
    if (image.size === 0 || image.size > 10 * 1024 * 1024) {
      setError(
        "Размер изображения должен быть больше нуля и не превышать 10 МБ",
      );
      return;
    }
    setError("");
    setFile(image);
  };
  const readClipboard = async () => {
    setReading(true);
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = (
          Object.keys(imageFormats) as (keyof typeof imageFormats)[]
        ).find((format) => item.types.includes(format));
        if (!type) continue;
        const blob = await item.getType(type);
        selectImage(
          new File([blob], "Из буфера." + imageFormats[type], { type }),
        );
        return;
      }
      selectImage();
    } catch {
      setError(
        "Буфер недоступен. Вставьте картинку через Ctrl+V или ⌘V в области загрузки.",
      );
    } finally {
      setReading(false);
    }
  };
  const complete = async (upload: boolean) => {
    if (busy || reading) return;
    if (upload && !file) {
      setError("Выберите изображение до 10 МБ");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api(
        link + (upload ? "/upload" : "/skip"),
        upload ? file : {},
        30_000,
      );
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="admin-manual-task">
      <h3>
        {task.roomName} · {task.roomCode}
      </h3>
      <p>
        Раунд {task.round}, цепочка {task.chain}
        {task.paused
          ? " · Пауза"
          : task.deadlineAt
            ? " · Осталось " +
              Math.max(
                0,
                Math.ceil((task.deadlineAt - task.serverNow) / 1000),
              ) +
              " с"
            : ""}
      </p>
      <label className="game-field">
        <span>Промпт для генерации</span>
        <textarea readOnly value={task.prompt} rows={3} />
      </label>
      <GameButton
        icon="copy"
        onClick={async () =>
          setNotice(
            (await copyText(task.prompt))
              ? "Промпт скопирован"
              : "Выделите промпт и скопируйте его",
          )
        }
      >
        Скопировать промпт
      </GameButton>
      {notice && <p role="status">{notice}</p>}
      {error && <GameNotice alert>{error}</GameNotice>}
      <form
        className="admin-manual-form"
        onSubmit={(event) => {
          event.preventDefault();
          void complete(true);
        }}
      >
        <div
          className="admin-image-drop"
          role="group"
          aria-label="Добавить изображение"
          tabIndex={0}
          data-dragging={dragging}
          onPaste={(event) => {
            if (busy || reading) return;
            event.preventDefault();
            const data = event.clipboardData;
            const image =
              data.files[0] ??
              Array.from(data.items)
                .find((item) => item.kind === "file")
                ?.getAsFile();
            selectImage(image ?? undefined);
          }}
          onDragEnter={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            dragDepth.current++;
            if (!busy && !reading) setDragging(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect =
              !busy && !reading && event.dataTransfer.types.includes("Files")
                ? "copy"
                : "none";
          }}
          onDragLeave={() => {
            dragDepth.current = Math.max(0, dragDepth.current - 1);
            if (!dragDepth.current) setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            dragDepth.current = 0;
            setDragging(false);
            if (!busy && !reading) selectImage(event.dataTransfer.files[0]);
          }}
        >
          <strong>Перетащите или вставьте картинку</strong>
          <p>Ctrl+V или ⌘V · PNG, JPEG или WebP до 10 МБ</p>
          <div className="admin-actions">
            {typeof navigator.clipboard?.read === "function" && (
              <GameButton
                disabled={busy || reading}
                onClick={() => void readClipboard()}
              >
                Вставить из буфера
              </GameButton>
            )}
            <label className="game-field">
              <span>Выбрать файл</span>
              <input
                type="file"
                accept={imageAccept}
                disabled={busy || reading}
                onChange={(event) => {
                  const image = event.target.files?.[0];
                  if (image) selectImage(image);
                  event.target.value = "";
                }}
              />
            </label>
          </div>
          {file && <p role="status">Готово к загрузке · {file.name}</p>}
        </div>
        <div className="admin-actions">
          <GameButton
            type="submit"
            tone="primary"
            disabled={busy || reading || !file}
          >
            Загрузить в игру
          </GameButton>
          <GameButton
            disabled={busy || reading}
            onClick={() => void complete(false)}
          >
            Пропустить
          </GameButton>
        </div>
      </form>
    </li>
  );
}

export function ManualGenerationQueue({
  tasks,
  api,
  copyText,
  refresh,
}: {
  tasks: ManualGeneration[];
  api: AdminApi;
  copyText: (value: string) => Promise<boolean>;
  refresh: () => Promise<void>;
}) {
  return (
    <section
      className="admin-section admin-generation"
      aria-label="Ручная очередь"
    >
      <h2>Ручная очередь</h2>
      {tasks.length ? (
        <ul className="admin-manual-tasks">
          {tasks.map((task) => (
            <ManualTask
              key={task.id}
              task={task}
              api={api}
              copyText={copyText}
              refresh={refresh}
            />
          ))}
        </ul>
      ) : (
        <p>Заданий на ручную генерацию пока нет.</p>
      )}
    </section>
  );
}
