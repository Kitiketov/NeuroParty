import { GameButton, GameNotice } from "./game-ui.js";
import { useEffect, useRef, useState } from "react";

type Crop = { x: number; y: number; zoom: number };
const center: Crop = { x: 0.5, y: 0.5, zoom: 1 };
const clamp = (n: number) => Math.max(0, Math.min(1, n));
function draw(canvas: HTMLCanvasElement, image: ImageBitmap, crop: Crop) {
  const size = Math.min(image.width, image.height) / crop.zoom;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    image,
    (image.width - size) * crop.x,
    (image.height - size) * crop.y,
    size,
    size,
    0,
    0,
    canvas.width,
    canvas.height,
  );
}
export function AvatarEditor({
  onSave,
}: {
  onSave: (data: string) => Promise<void> | void;
}) {
  const [image, setImage] = useState<ImageBitmap>(),
    [crop, setCrop] = useState<Crop>(center),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const preview = useRef<HTMLCanvasElement>(null),
    generation = useRef(0),
    drag = useRef<{ x: number; y: number; crop: Crop } | null>(null);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => () => image?.close(), [image]);
  useEffect(() => {
    if (image && preview.current) draw(preview.current, image, crop);
  }, [image, crop]);
  async function load(file?: File) {
    if (!file) return;
    const version = ++generation.current;
    setError("");
    setImage(undefined);
    try {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size > 20 * 1024 * 1024
      )
        throw new Error("Выберите JPG, PNG или WebP до 20 МБ.");
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      if (version !== generation.current) {
        bitmap.close();
        return;
      }
      setCrop(center);
      setImage(bitmap);
    } catch (e) {
      if (version === generation.current)
        setError(
          e instanceof Error && e.message.startsWith("Выберите")
            ? e.message
            : "Не удалось открыть фото. Попробуйте другое изображение.",
        );
    }
  }
  async function save() {
    if (!image || busy) return;
    setBusy(true);
    setError("");
    try {
      const tile = document.createElement("canvas");
      tile.width = tile.height = 128;
      draw(tile, image, crop);
      await onSave(tile.toDataURL("image/png"));
      setImage(undefined);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="avatar-editor">
      <label>
        Загрузить своё фото
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(e) => {
            void load(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {error && <GameNotice alert>{error}</GameNotice>}
      {image && (
        <>
          <p>
            Перетащите фото внутри круга. Для точной настройки используйте
            стрелки.
          </p>
          <canvas
            className="avatar-crop-preview"
            ref={preview}
            width={240}
            height={240}
            tabIndex={0}
            aria-label="Кадр аватара. Стрелки перемещают область кадра."
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.focus();
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, crop };
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              const d = drag.current,
                size = Math.min(image.width, image.height) / d.crop.zoom,
                scale = size / e.currentTarget.getBoundingClientRect().width;
              setCrop({
                ...d.crop,
                x:
                  image.width > size
                    ? clamp(
                        d.crop.x -
                          ((e.clientX - d.x) * scale) / (image.width - size),
                      )
                    : 0.5,
                y:
                  image.height > size
                    ? clamp(
                        d.crop.y -
                          ((e.clientY - d.y) * scale) / (image.height - size),
                      )
                    : 0.5,
              });
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
            onKeyDown={(e) => {
              if (
                !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
                  e.key,
                )
              )
                return;
              e.preventDefault();
              setCrop({
                ...crop,
                x: clamp(
                  crop.x +
                    (e.key === "ArrowLeft"
                      ? -0.02
                      : e.key === "ArrowRight"
                        ? 0.02
                        : 0),
                ),
                y: clamp(
                  crop.y +
                    (e.key === "ArrowUp"
                      ? -0.02
                      : e.key === "ArrowDown"
                        ? 0.02
                        : 0),
                ),
              });
            }}
          />
          <label className="avatar-zoom">
            Масштаб
            <input
              type="range"
              min="1"
              max="4"
              step=".05"
              value={crop.zoom}
              onChange={(e) =>
                setCrop({ ...crop, zoom: Number(e.target.value) })
              }
            />
          </label>
          <div className="avatar-crop-actions">
            <GameButton
              type="button"
              disabled={busy}
              onClick={() => void save()}
              tone="primary"
            >
              Применить фото
            </GameButton>
            <GameButton
              type="button"
              disabled={busy}
              onClick={() => setImage(undefined)}
            >
              Отмена
            </GameButton>
          </div>
        </>
      )}
    </div>
  );
}
