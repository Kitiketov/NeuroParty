const paths = {
  picture: "M4 4h16v16H4z M4 17l5-6 4 4 3-3 4 5 M15 8h.01",
  gamepad:
    "M8 6h8c3 0 4 2 5 7l.5 3c.4 2.8-2 4-4 2l-2.5-2.5H9L6.5 18c-2 2-4.4.8-4-2l.5-3c1-5 2-7 5-7Z M6 11h4m-2-2v4m7-2h.01m3 2h.01",
  link: "m10 14 4-4m-5 2-2 2a3.5 3.5 0 0 0 5 5l3-3m0-4 2-2a3.5 3.5 0 0 0-5-5L9 8",
  people:
    "M15 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM4 20v-1a6 6 0 0 1 6-6h3a6 6 0 0 1 6 6v1m-2-15a3.5 3.5 0 0 1 0 6m2 3a5 5 0 0 1 3 5",
  play: "m7 4 13 8-13 8Z",
  sparkles:
    "m10 4 2.1 6L18 12l-5.9 2.1L10 20l-2.1-5.9L2 12l5.9-2Zm9-2 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z",
};

export function RoomIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      className="room-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
