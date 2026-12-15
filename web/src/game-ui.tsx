import {
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";

const artDirectory = "/images/v2";

const iconFiles = {
  help: "help",
  exit: "exit",
  send: "send",
  sendMuted: "send-muted",
  accepted: "accepted",
  copy: "copy",
  clock: "clock",
  flame: "flame",
  wand: "wand",
  magic: "magic",
  link: "link",
  addPlayer: "add-player",
} as const;

export type GameIconName = keyof typeof iconFiles;

export function GameIcon({ name }: { name: GameIconName }) {
  return (
    <img
      className={`game-icon game-icon-${name}`}
      src={`${artDirectory}/${iconFiles[name]}.svg`}
      alt=""
      aria-hidden="true"
    />
  );
}

type GameButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: "primary" | "secondary";
  icon?: GameIconName;
};

export function GameButton({
  tone = "secondary",
  icon,
  className = "",
  type = "button",
  children,
  ...props
}: GameButtonProps) {
  return (
    <button
      className={`game-button game-button-${tone} ${className}`}
      type={type}
      {...props}
    >
      {icon && <GameIcon name={icon} />}
      {children}
    </button>
  );
}

export function IconButton({
  icon,
  label,
  className = "",
  type = "button",
  ...props
}: Omit<GameButtonProps, "children" | "tone" | "icon"> & {
  icon: GameIconName;
  label: string;
}) {
  return (
    <button
      type={type}
      className={`game-icon-button ${className}`}
      aria-label={label}
      title={label}
      {...props}
    >
      <GameIcon name={icon} />
    </button>
  );
}

export function TextField({
  label,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    <label className="game-field">
      <span>{label}</span>
      <input {...input} />
    </label>
  );
}

const avatarOptions = [
  ["Кот", "cat"],
  ["Лягушка", "frog"],
  ["Кролик", "rabbit"],
  ["Пришелец", "alien"],
  ["Помидор", "tomato"],
  ["Облако", "cloud"],
  ["Цыплёнок", "chick"],
  ["Цветок", "flower"],
] as const;

export const gameAvatarNames = avatarOptions.map(([name]) => name);

export function PlayerAvatar({
  player,
}: {
  player: { avatarId: number; avatarImage?: string };
}) {
  const [, file] = avatarOptions[player.avatarId] ?? avatarOptions[0];
  return (
    <img
      className={`game-avatar${player.avatarImage ? " game-avatar-photo" : ""}`}
      src={player.avatarImage || `${artDirectory}/avatar-${file}.webp`}
      width={32}
      height={32}
      alt=""
    />
  );
}

export function RobotArt({ className = "" }: { className?: string }) {
  return (
    <img
      className={`game-robot ${className}`}
      src={`${artDirectory}/robot.svg`}
      alt=""
    />
  );
}

export function GameBackdrop({
  scene,
}: {
  scene: "home" | "lobby" | "room" | "reveal" | "finish";
}) {
  return (
    <div
      className={`game-backdrop game-backdrop-${scene}`}
      aria-hidden="true"
    />
  );
}

export function ProgressSegments({
  total,
  done,
  label,
  tone = "accent",
  announcement = false,
  caption,
}: {
  total: number;
  done: number;
  label: string;
  tone?: "accent" | "ready";
  announcement?: boolean;
  caption?: string;
}) {
  const labelId = useId();
  const count = `${done} из ${total}`;
  return (
    <div
      className={`game-progress game-progress-${tone}${caption ? " game-progress-caption" : ""}`}
    >
      <div className="game-progress-label">
        <span id={labelId}>{caption ?? label}</span>
        {!caption && (
          <strong role={announcement ? "status" : undefined}>{count}</strong>
        )}
      </div>
      <div
        className="game-segments"
        role="progressbar"
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={Math.max(1, total)}
        aria-valuenow={done}
        aria-valuetext={count}
      >
        {Array.from({ length: total }, (_, index) => (
          <span key={index} data-filled={index < done} />
        ))}
      </div>
    </div>
  );
}

export function GameNotice({
  title,
  children,
  action,
  alert = false,
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  alert?: boolean;
}) {
  return (
    <div className="game-notice" role={alert ? "alert" : "status"}>
      <div>
        {title && <strong>{title}</strong>}
        <p>{children}</p>
      </div>
      {action}
    </div>
  );
}
