import type { ReactNode } from "react";

export function PromptDiff({
  before,
  after,
}: {
  before: string;
  after: string;
}) {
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
  const parts: ReactNode[] = [];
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
