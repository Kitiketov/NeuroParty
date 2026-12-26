import { useEffect, useRef, useState } from "react";
import {
  glasnaBase,
  type GenerationMode,
  type GenerationSettingsView,
  type GenerationStage,
  type GlasnaCheck,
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

const glasnaModels = [
  { name: "Гласна · Nano Banana 3", model: "nano-banana-3" },
  { name: "Гласна · Qwen Image 3 Pro", model: "qwen-image-3-pro" },
];
const providerLimit = 8;
const rubles = new Intl.NumberFormat("ru-RU", {
  style: "currency",
  currency: "RUB",
});
type CheckState = { busy?: boolean; message?: string; alert?: boolean };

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
  api,
}: {
  stage: GenerationStage;
  entries: ProviderDraft[];
  demo: boolean;
  change: (next: ProviderDraft[]) => void;
  api: AdminApi;
}) {
  const [checks, setChecks] = useState<Record<string, CheckState>>({});
  const image = stage === "image";
  const kinds: ProviderKind[] = demo
    ? ["mock"]
    : image
      ? ["tokvian", "openai"]
      : ["groq", "openai"];
  const missingGlasnaModels = glasnaModels.filter(
    ({ model }) =>
      !entries.some(
        (entry) =>
          entry.base.replace(/\/$/, "") === glasnaBase && entry.model === model,
      ),
  );
  const setCheck = (id: string, state: CheckState) =>
    setChecks((current) => ({ ...current, [id]: state }));
  const edit = (id: string, data: Partial<ProviderDraft>) => {
    setCheck(id, {});
    change(
      entries.map((entry) => (entry.id === id ? { ...entry, ...data } : entry)),
    );
  };
  const checkGlasna = async ({
    id,
    base,
    model,
    size,
    apiKey,
  }: ProviderDraft) => {
    setCheck(id, { busy: true });
    try {
      const result: GlasnaCheck = await api(
        "/admin/generation/check-glasna?profile=live",
        { id, base, model, size, apiKey },
      );
      const summary = `Ключ принят. Баланс ${rubles.format(result.balanceRub)}. Оценка за картинку ${rubles.format(result.estimatedCostRub)}.`;
      setCheck(id, {
        message: result.fundsAvailable
          ? summary
          : `${summary} Для резерва ${rubles.format(result.holdRub)} не хватает баланса или лимита ключа.`,
        alert: !result.fundsAvailable,
      });
    } catch (error) {
      setCheck(id, { message: (error as Error).message, alert: true });
    }
  };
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
        <fieldset
          className="admin-provider"
          key={entry.id}
          disabled={checks[entry.id]?.busy}
        >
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
            {image &&
              !demo &&
              entry.base.trim().replace(/\/$/, "") === glasnaBase && (
                <GameButton
                  disabled={
                    !(entry.apiKey?.trim() || entry.hasKey) ||
                    !entry.model.trim() ||
                    !entry.size.trim()
                  }
                  onClick={() => void checkGlasna(entry)}
                >
                  {checks[entry.id]?.busy ? "Проверяем…" : "Проверить ключ"}
                </GameButton>
              )}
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
          {checks[entry.id]?.message && (
            <p role={checks[entry.id].alert ? "alert" : "status"}>
              {checks[entry.id].message}
            </p>
          )}
        </fieldset>
      ))}
      <div className="admin-actions">
        <GameButton
          disabled={entries.length >= providerLimit}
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
        {image && !demo && missingGlasnaModels.length > 0 && (
          <GameButton
            disabled={
              entries.length + missingGlasnaModels.length > providerLimit
            }
            onClick={() =>
              change([
                ...entries,
                ...missingGlasnaModels.map((model) => ({
                  id: commandId(),
                  ...providerDefaults("image", "openai"),
                  ...model,
                  base: glasnaBase,
                  timeoutMs: 180_000,
                })),
              ])
            }
          >
            Добавить модели Гласны
          </GameButton>
        )}
      </div>
    </section>
  );
}

export function GenerationSettingsPanel({
  api,
  demo,
  onModeChange,
}: {
  api: AdminApi;
  demo: boolean;
  onModeChange: (demo: boolean) => void;
}) {
  const [editingDemo, setEditingDemo] = useState(demo);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState("");
  const switchMode = async (demo: boolean) => {
    setSwitching(true);
    setSwitchError("");
    try {
      const result: { demo: boolean } = await api("/admin/generation/mode", {
        demo,
      });
      onModeChange(result.demo);
    } catch (error) {
      setSwitchError((error as Error).message);
    } finally {
      setSwitching(false);
    }
  };
  return (
    <section
      className="admin-section admin-generation"
      aria-label="Настройки генерации"
    >
      <h2>Режим генерации</h2>
      <nav aria-label="Режим новых матчей">
        <GameButton
          aria-pressed={demo}
          disabled={switching}
          onClick={() => !demo && void switchMode(true)}
        >
          Демо
        </GameButton>
        <GameButton
          aria-pressed={!demo}
          disabled={switching}
          onClick={() => demo && void switchMode(false)}
        >
          Реальные генерации
        </GameButton>
      </nav>
      <p role="status">
        {switching
          ? "Переключаем режим…"
          : demo
            ? "Новые матчи используют демогенерацию."
            : "Новые матчи используют реальные API. Запросы могут списывать баланс."}
      </p>
      {switchError && <GameNotice alert>{switchError}</GameNotice>}
      <h3>Настройки провайдеров</h3>
      <nav aria-label="Редактируемый профиль">
        <GameButton
          aria-pressed={editingDemo}
          onClick={() => setEditingDemo(true)}
        >
          Демо-профиль
        </GameButton>
        <GameButton
          aria-pressed={!editingDemo}
          onClick={() => setEditingDemo(false)}
        >
          Реальные провайдеры
        </GameButton>
      </nav>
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
  const endpoint = `/admin/generation?profile=${demo ? "demo" : "live"}`;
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
      if (next.profile !== (demo ? "demo" : "live"))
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
                api={api}
                change={(image) => change({ image })}
              />
              <ProviderList
                stage="text"
                entries={settings.text}
                demo={demo}
                api={api}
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
  onComplete,
}: {
  task: ManualGeneration;
  api: AdminApi;
  copyText: (value: string) => Promise<boolean>;
  onComplete: (upload: boolean) => void;
}) {
  const [file, setFile] = useState<File>();
  const [action, setAction] = useState<"upload" | "skip">();
  const busy = action !== undefined;
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);
  const dragDepth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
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
    setAction(upload ? "upload" : "skip");
    setError("");
    try {
      await api(
        link + (upload ? "/upload" : "/skip"),
        upload ? file : {},
        upload ? 90_000 : 30_000,
      );
    } catch (e) {
      setError((e as Error).message);
      setAction(undefined);
      return;
    }
    onComplete(upload);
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
          <p>Ctrl+V или ⌘V · PNG, JPEG или WebP до 10 МБ и 4096 × 4096</p>
          <div className="admin-actions">
            {typeof navigator.clipboard?.read === "function" && (
              <GameButton
                disabled={busy || reading}
                onClick={() => void readClipboard()}
              >
                {reading ? "Читаем буфер…" : "Вставить из буфера"}
              </GameButton>
            )}
            <GameButton
              disabled={busy || reading}
              onClick={() => fileInput.current?.click()}
            >
              Выбрать файл
            </GameButton>
            <input
              ref={fileInput}
              hidden
              type="file"
              accept={imageAccept}
              disabled={busy || reading}
              onChange={(event) => {
                const image = event.target.files?.[0];
                if (image) selectImage(image);
                event.target.value = "";
              }}
            />
          </div>
          {file && (
            <p role="status">
              {action === "upload" ? "Отправляем в игру" : "Выбран файл"} ·{" "}
              {file.name}
            </p>
          )}
        </div>
        <div className="admin-actions">
          <GameButton
            type="submit"
            tone="primary"
            disabled={busy || reading || !file}
          >
            {action === "upload" ? "Загружаем…" : "Загрузить в игру"}
          </GameButton>
          <GameButton
            disabled={busy || reading}
            onClick={() => void complete(false)}
          >
            {action === "skip" ? "Пропускаем…" : "Пропустить"}
          </GameButton>
        </div>
        {error && <GameNotice alert>{error}</GameNotice>}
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
  const [result, setResult] = useState("");
  return (
    <section
      className="admin-section admin-generation"
      aria-label="Ручная очередь"
    >
      <h2>Ручная очередь</h2>
      {result && <GameNotice>{result}</GameNotice>}
      {tasks.length ? (
        <ul className="admin-manual-tasks">
          {tasks.map((task) => (
            <ManualTask
              key={task.id}
              task={task}
              api={api}
              copyText={copyText}
              onComplete={(upload) => {
                setResult(
                  `${task.roomCode}, раунд ${task.round}, цепочка ${task.chain}. ` +
                    (upload ? "Картинка загружена в игру." : "Задание пропущено."),
                );
                // Опрос админки обновит очередь, если этот запрос не пройдёт.
                void refresh().catch(() => {});
              }}
            />
          ))}
        </ul>
      ) : (
        <p>Заданий на ручную генерацию пока нет.</p>
      )}
    </section>
  );
}
