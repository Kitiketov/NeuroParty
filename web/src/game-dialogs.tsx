import { useEffect, useId, useMemo, useRef, type ReactNode } from "react";
import { GameButton } from "./game-ui.js";
import { inviteQr } from "./invite-qr.js";

function GameDialog({
  title,
  children,
  actions,
  footer,
  onClose,
  dismissOnBackdrop = false,
}: {
  title: string;
  children: ReactNode;
  actions: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  dismissOnBackdrop?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="game-dialog game-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (dismissOnBackdrop && event.target === event.currentTarget)
          onClose();
      }}
    >
      <div className="game-dialog-content">
        <div className="game-dialog-heading">
          <h2 id={titleId}>{title}</h2>
          {dismissOnBackdrop && (
            <button
              className="game-icon-button"
              type="button"
              aria-label="Закрыть"
              onClick={onClose}
            >
              ×
            </button>
          )}
        </div>
        <div className="game-dialog-body">{children}</div>
        <div className="game-dialog-actions">{actions}</div>
        {footer && <div className="game-dialog-footer">{footer}</div>}
      </div>
    </dialog>
  );
}

export function InviteQrDialog({
  url,
  copied,
  onCopy,
  onClose,
}: {
  url: string;
  copied: boolean;
  onCopy: () => void;
  onClose: () => void;
}) {
  const qr = useMemo(() => {
    const matrix = inviteQr(url);
    if (!matrix) return undefined;
    const segments: string[] = [];
    const margin = 4;
    matrix.forEach((row, y) => {
      row.forEach((dark, x) => {
        if (dark) segments.push(`M${x + margin} ${y + margin}h1v1h-1z`);
      });
    });
    return { path: segments.join(""), size: matrix.length + 2 * margin };
  }, [url]);
  const local = /^(localhost\.?|127\..*|\[::1\])$/.test(new URL(url).hostname);

  return (
    <GameDialog
      title="QR-код для входа"
      onClose={onClose}
      dismissOnBackdrop
      actions={
        <>
          <GameButton onClick={onCopy} icon="link">
            <span aria-live="polite">
              {copied ? "Ссылка скопирована" : "Скопировать ссылку"}
            </span>
          </GameButton>
          <GameButton tone="primary" onClick={onClose}>
            Готово
          </GameButton>
        </>
      }
    >
      {qr ? (
        <>
          <p>Наведи камеру телефона на QR-код, чтобы открыть вход в комнату.</p>
          <svg
            className="game-invite-qr"
            viewBox={`0 0 ${qr.size} ${qr.size}`}
            role="img"
            aria-label="QR-код со ссылкой-приглашением"
            shapeRendering="crispEdges"
          >
            <rect width={qr.size} height={qr.size} fill="#fff" />
            <path d={qr.path} fill="#000" />
          </svg>
          {local && (
            <p>
              Открой игру по адресу, доступному с телефона, и покажи QR-код
              снова.
            </p>
          )}
        </>
      ) : (
        <p>Ссылка слишком длинная для QR-кода. Её можно скопировать.</p>
      )}
    </GameDialog>
  );
}

export function RulesDialog({
  demo,
  onClose,
  onAdmin,
}: {
  demo: boolean;
  onClose: () => void;
  onAdmin: () => void;
}) {
  return (
    <GameDialog
      title="Как это работает?"
      onClose={onClose}
      dismissOnBackdrop
      actions={
        <>
          <GameButton onClick={onAdmin}>Админ-панель</GameButton>
          <GameButton tone="primary" onClick={onClose}>
            Всё понятно
          </GameButton>
        </>
      }
    >
      <ol>
        <li>Соберите от 3 до 8 друзей в одной комнате.</li>
        <li>Придумайте сцену. Нейронка нарисует её и передаст дальше.</li>
        <li>Описывайте полученные картинки. Хаос будет менять ваши промпты.</li>
        <li>В финале ведущий раскроет все цепочки. Сравните начало и конец!</li>
      </ol>
      <p>
        Не успел? Первый ход получит безопасную идею автоматически. В остальных
        раундах картинка просто пойдёт дальше.
      </p>
      <p className="game-dialog-note">
        Не вводите личные данные. В AI-режиме промпты передаются Tokvian и Groq
        (либо настроенным провайдерам). Не просите запрещённый контент.
        Отклонённые промпты скрываются. Матчи хранятся до 48 часов после
        завершения.
      </p>
      {demo && <p className="game-dialog-note">Демо · без AI-расходов</p>}
    </GameDialog>
  );
}

export function LeaveDialog({
  busy,
  onClose,
  onLeave,
  onAbort,
}: {
  busy: boolean;
  onClose: () => void;
  onLeave: () => void;
  onAbort?: () => void;
}) {
  return (
    <GameDialog
      title="Выйти из комнаты?"
      onClose={onClose}
      actions={
        <>
          <GameButton tone="primary" onClick={onClose}>
            Остаться
          </GameButton>
          <GameButton disabled={busy} onClick={onLeave}>
            Выйти
          </GameButton>
        </>
      }
      footer={
        onAbort && (
          <button
            type="button"
            className="game-dialog-danger-link"
            disabled={busy}
            onClick={onAbort}
          >
            Завершить комнату для всех
          </button>
        )
      }
    >
      <p>
        Ты покинешь своё место. Если игра идёт, твои следующие ходы будут
        пропущены.
      </p>
    </GameDialog>
  );
}
