import { IconButton, RobotArt } from "./game-ui.js";

export function GameHeader({
  inRoom,
  onHelp,
  onLeave,
}: {
  inRoom: boolean;
  onHelp: () => void;
  onLeave: () => void;
}) {
  return (
    <header className="game-header">
      <a
        className="game-brand"
        href="/"
        onClick={(event) => {
          if (inRoom) {
            event.preventDefault();
            onLeave();
          }
        }}
      >
        <RobotArt />
        <span className="game-brand-copy">
          <strong>НейроГартик</strong>
          <small>Буга-буга, алё-люну!</small>
        </span>
      </a>
      <div className="game-header-actions">
        <IconButton icon="help" label="Как играть" onClick={onHelp} />
        {inRoom && (
          <IconButton icon="exit" label="Выйти из комнаты" onClick={onLeave} />
        )}
      </div>
    </header>
  );
}
