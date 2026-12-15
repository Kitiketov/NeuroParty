// Preset selected in neuro-galaxy-v11.html. Time values are in seconds.
export const galaxy = {
  width: 748,
  height: 346,
  tilt: 72,
  roll: 174,
  speed: 1,
  duration: 2.55,
  charge: 0.23,
  travel: 0.69,
  widen: 0.23,
  tailStart: 0.16,
  tailEnd: 0.86,
  twist: 1,
  feather: 11.5,
  starFade: 0.82,
};

const centerX = galaxy.width / 2;
const centerY = galaxy.height / 2;
const fullTurn = Math.PI * 2;
const roll = ((galaxy.roll - 180) * Math.PI) / 180;
const flatten = Math.cos((galaxy.tilt * Math.PI) / 180);
const cosRoll = Math.cos(roll);
const sinRoll = Math.sin(roll);
const scale = Math.min(
  1.48,
  (galaxy.height - 34) / (470 * Math.hypot(sinRoll, flatten * cosRoll) + 30),
);
const revealRadius =
  Math.hypot(
    centerX * cosRoll - centerY * sinRoll,
    (centerX * sinRoll + centerY * cosRoll) / flatten,
  ) +
  45 / flatten;

const clamp = (x: number) => Math.max(0, Math.min(1, x));
function smooth(x: number) {
  const u = clamp(x);
  return u * u * (3 - 2 * u);
}
function random(seed: number) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function gaussian(a: number, b: number) {
  const sample =
    Math.sqrt(-2 * Math.log(Math.max(0.001, random(a)))) *
    Math.cos(fullTurn * random(b));
  return Math.max(-2.2, Math.min(2.2, sample));
}
type Point = [number, number];
function project(x: number, y: number): Point {
  return [x * cosRoll - y * sinRoll, x * sinRoll + y * cosRoll];
}
function polygon(points: Point[]) {
  return (
    "M" +
    points.map(([x, y]) => x.toFixed(2) + " " + y.toFixed(2)).join(" L") +
    " Z"
  );
}

type ParticleKind = "arm" | "branch" | "dust" | "core";
type Particle = {
  id: number;
  kind: ParticleKind;
  arm: number;
  base: number;
  phase: number;
  lifetime: number;
  size: number;
  color: string;
};
const families: [ParticleKind, number, number, number, number, number][] = [
  ["arm", 2, 78, 1.55, 8, 1.45],
  ["branch", 2, 34, 1, 3.9, 1.5],
  ["dust", 1, 76, 0.48, 1.7, 2],
  ["core", 1, 28, 0.8, 4.3, 2],
];
export const particles: Particle[] = [];
for (const [kind, arms, count, min, spread, power] of families) {
  for (let arm = 0; arm < arms; arm++) {
    for (let i = 0; i < count; i++) {
      const id = particles.length + 1;
      const c = random(id * 9);
      particles.push({
        id,
        kind,
        arm,
        base: (i + 0.65) / count,
        phase: random(id * 4),
        lifetime: 4.2 + random(id * 6) * 5.8,
        size: min + random(id * 5) ** power * spread,
        color:
          c < 0.12
            ? "#ffdb65"
            : c < 0.43
              ? "#e5d2ff"
              : c < 0.79
                ? "#b68bea"
                : "#9250d5",
      });
    }
  }
}
export const dustGlows = Array.from({ length: 32 }, (_, i) => ({
  arm: i % 4,
  fraction: 0.12 + 0.79 * random(i * 59 + 12),
  offset: (random(i * 31 + 2) - 0.5) * 0.24,
  radius: 13 + random(i * 72 + 3) * 17,
  phase: random(i * 27 + 9) * fullTurn,
}));

function particlePosition(p: Particle, time: number) {
  const cycle = time / p.lifetime + p.phase;
  const birth = Math.floor(cycle);
  const u = cycle - birth;
  const seed = p.id * 97 + birth * 31;
  const life = smooth(u / 0.15) * smooth((1 - u) / 0.21);
  const depth = gaussian(seed + 11, seed + 19);
  let r: number, angle: number, alpha: number, z: number;
  if (p.kind === "arm" || p.kind === "branch") {
    const branch = p.kind === "branch";
    r = Math.max(
      9,
      (branch ? 65 : 16) +
        p.base * (branch ? 154 : 215) +
        gaussian(seed + 1, seed + 7) * (branch ? 5 : 12) +
        (0.5 - u) * 13,
    );
    angle =
      p.arm * Math.PI +
      5.1 * (r / 232) ** 0.83 +
      time * 0.115 +
      (branch ? 0.62 + 0.52 * p.base : 0) +
      gaussian(seed + 2, seed + 8) * (branch ? 0.1 : 0.17 + 0.19 * p.base);
    z = depth * (branch ? 2.3 : 4.5) * (1 - 0.45 * p.base);
    alpha =
      life *
      (branch ? 0.75 : 1) *
      (0.78 + 0.22 * random(seed + 3)) *
      (1 - 0.22 * p.base ** 2);
  } else {
    const dust = p.kind === "dust";
    r = (dust ? 14 : 3) + Math.sqrt(random(seed + 4)) * (dust ? 221 : 41);
    angle = fullTurn * random(seed + 5) + time * (dust ? 0.085 : 0.24);
    z = depth * (dust ? 5 : 8);
    alpha = life * (dust ? 0.25 + 0.28 * random(seed + 3) : 0.8);
  }
  const near = Math.sin(angle);
  const [x, y] = project(r * Math.cos(angle), r * near * flatten + z);
  return {
    x,
    y,
    alpha: alpha * (0.82 + 0.18 * near),
    size:
      p.size *
      (0.95 + 0.13 * near) *
      (0.89 + 0.11 * Math.sin(time * 1.6 + p.id)),
  };
}

function bandPoint(index: number, fraction: number, time: number, offset = 0) {
  const branch = index >= 2;
  const r = (branch ? 65 : 16) + fraction * (branch ? 154 : 215);
  const angle =
    (index % 2) * Math.PI +
    5.1 * (r / 232) ** 0.83 +
    time * 0.115 +
    (branch ? 0.62 + 0.52 * fraction : 0) +
    offset;
  return project(r * Math.cos(angle), r * Math.sin(angle) * flatten);
}

export function createGalaxyPainter(svg: SVGSVGElement) {
  const layer = (name: string) =>
    svg.querySelector(`[data-galaxy-layer="${name}"]`)!;
  const halo = layer("halo");
  const chargeGlow = layer("charge");
  const bands = layer("bands");
  const core = layer("core");
  const openingCore = layer("openingCore");
  const tail = layer("tail");
  const finish = layer("finish");
  const arms = [...svg.querySelectorAll("[data-galaxy-arm]")];
  const stars = [...svg.querySelectorAll("[data-galaxy-star]")];
  const mist = [...svg.querySelectorAll("[data-galaxy-mist]")];
  const glows = [...svg.querySelectorAll("[data-galaxy-glow]")];
  const backdrop = layer("backdrop");
  layer("disk").setAttribute("ry", String(254 * flatten + 10));

  function drawMask(open: number, phase: number) {
    if (open <= 0 || open >= 1) {
      backdrop.removeAttribute("mask");
      for (const arm of arms) arm.removeAttribute("d");
      tail.removeAttribute("d");
      openingCore.setAttribute("rx", "0");
      openingCore.setAttribute("ry", "0");
      finish.setAttribute("opacity", open >= 1 ? "1" : "0");
      return;
    }
    backdrop.setAttribute("mask", `url(#${svg.dataset.mask})`);
    const front = revealRadius * Math.min(1, open / galaxy.travel);
    const cleared =
      revealRadius * Math.max(0, (open - galaxy.widen) / galaxy.travel);
    openingCore.setAttribute("rx", cleared.toFixed(2));
    openingCore.setAttribute("ry", (cleared * flatten).toFixed(2));
    const inner = Math.max(0, cleared - 12 / flatten);
    const point = (r: number, arm: number, side: number): Point => {
      const local = smooth(
        (open - (galaxy.travel * r) / revealRadius) / galaxy.widen,
      );
      const width = (Math.PI / 2 + 0.065) * local;
      const angle =
        arm * Math.PI +
        5.1 * galaxy.twist * (r / (232 * scale)) ** 0.83 +
        phase +
        side * width;
      const [x, y] = project(
        r * Math.cos(angle),
        r * Math.sin(angle) * flatten,
      );
      return [centerX + x, centerY + y];
    };
    arms.forEach((element, arm) => {
      const upper: Point[] = [];
      const lower: Point[] = [];
      for (let i = 0; i <= 180; i++) {
        const r = inner + ((front - inner) * i) / 180;
        upper.push(point(r, arm, 1));
        lower.push(point(r, arm, -1));
      }
      for (let j = 1; j < 24; j++)
        upper.push(point(front, arm, 1 - (2 * j) / 24));
      for (let j = 1; j < 24; j++)
        lower.unshift(point(inner, arm, -1 + (2 * j) / 24));
      element.setAttribute("d", polygon(upper.concat(lower.reverse())));
    });
    if (open > galaxy.tailStart) {
      const q = clamp(
        (open - galaxy.tailStart) / (galaxy.tailEnd - galaxy.tailStart),
      );
      const pad = galaxy.feather * 2.8 + 2;
      const points = Array.from({ length: 160 }, (_, i): Point => {
        const angle = (fullTurn * i) / 160;
        const wave =
          0.16 * Math.sin(2 * angle - phase * 2 - 4.1 * q * galaxy.twist);
        const r = Math.SQRT2 * (q + wave * q * (1 - q));
        return [
          centerX + (centerX + pad) * r * Math.cos(angle),
          centerY + (centerY + pad) * r * Math.sin(angle),
        ];
      });
      tail.setAttribute("d", polygon(points));
    }
    finish.setAttribute("opacity", "0");
  }

  return (elapsed: number, revealStart: number | null) => {
    const q =
      revealStart === null
        ? 0
        : clamp((elapsed - revealStart) / galaxy.duration);
    const appear = smooth(elapsed / 1.1);
    const charge = smooth(q / 0.25) * (1 - smooth((q - 0.27) / 0.43));
    const open = smooth((q - galaxy.charge) / (1 - galaxy.charge));
    const fade = 1 - smooth((q - 0.38) / (galaxy.starFade - 0.38));
    const spread = scale * (1 - 0.09 * charge + 2.7 * open);
    const time = elapsed + 7.8 * q * q;
    const phase =
      ((revealStart ?? elapsed) +
        galaxy.duration * galaxy.charge +
        7.8 * galaxy.charge ** 2) *
      0.115;
    drawMask(open, phase);
    const center = `translate(${centerX} ${centerY})`;
    const rotate = `rotate(${galaxy.roll - 180})`;
    halo.setAttribute(
      "transform",
      `${center} ${rotate} scale(${spread * appear})`,
    );
    halo.setAttribute(
      "opacity",
      String(Math.min(1, appear * fade * (1 + 0.8 * charge))),
    );
    chargeGlow.setAttribute(
      "transform",
      `${center} ${rotate} scale(${scale * (1 + 1.1 * charge)})`,
    );
    chargeGlow.setAttribute("opacity", String(charge * 0.8 * appear));
    bands.setAttribute(
      "opacity",
      String(Math.min(1, appear * fade * (1 + 0.6 * charge))),
    );
    bands.setAttribute("transform", `${center} scale(${spread})`);
    mist.forEach((element, i) => {
      const upper: Point[] = [];
      const lower: Point[] = [];
      for (let j = 0; j <= 56; j++) {
        const v = j / 56;
        const [x, y] = bandPoint(i, v, time);
        const a = bandPoint(i, Math.max(0, v - 0.006), time);
        const b = bandPoint(i, Math.min(1, v + 0.006), time);
        const dx = b[0] - a[0],
          dy = b[1] - a[1];
        const taper = Math.sin(Math.PI * v) ** 0.67;
        const irregular =
          0.82 +
          0.17 * Math.sin(v * 18 + i * 2 + time * 0.18) +
          0.14 * Math.sin(v * 39 + i + time * 0.09);
        const half =
          ((i >= 2 ? 6 : 13) * taper * irregular) / (Math.hypot(dx, dy) || 1);
        upper.push([x - dy * half, y + dx * half]);
        lower.push([x + dy * half * 0.8, y - dx * half * 0.8]);
      }
      element.setAttribute("d", polygon(upper.concat(lower.reverse())));
    });
    glows.forEach((element, i) => {
      const g = dustGlows[i];
      const [x, y] = bandPoint(g.arm, g.fraction, time, g.offset);
      const [endX, endY] = bandPoint(
        g.arm,
        Math.min(1, g.fraction + 0.01),
        time,
        g.offset,
      );
      const degrees = (Math.atan2(endY - y, endX - x) * 180) / Math.PI;
      element.setAttribute(
        "transform",
        `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${degrees.toFixed(1)})`,
      );
      element.setAttribute(
        "opacity",
        (0.36 + 0.22 * Math.sin(time * 0.65 + g.phase)).toFixed(3),
      );
    });
    stars.forEach((element, i) => {
      const p = particlePosition(particles[i], time);
      const x = centerX + p.x * spread,
        y = centerY + p.y * spread;
      const size = Math.max(
        0.01,
        p.size * appear * Math.sqrt(scale) * (1 + 0.22 * charge - 0.45 * open),
      );
      element.setAttribute(
        "transform",
        `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${size.toFixed(2)})`,
      );
      element.setAttribute(
        "opacity",
        Math.min(1, p.alpha * appear * fade * (1 + 0.8 * charge)).toFixed(3),
      );
    });
    const coreSize =
      (10 + Math.sin(time * 1.8)) *
      Math.sqrt(scale) *
      appear *
      (1 + 0.75 * charge + 0.18 * open);
    core.setAttribute("transform", `${center} scale(${coreSize})`);
    core.setAttribute("opacity", String(appear * fade * 0.95));
  };
}
