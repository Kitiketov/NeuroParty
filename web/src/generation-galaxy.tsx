import { memo, useId, useLayoutEffect, useRef } from "react";
import {
  createGalaxyPainter,
  dustGlows,
  galaxy,
  particles,
} from "./galaxy-motion.js";

export const GenerationGalaxy = memo(function GenerationGalaxy({
  waiting,
  round,
  imageId,
}: {
  waiting: boolean;
  round?: number;
  imageId?: string;
}) {
  const prefix = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const previous = useRef({ waiting: false, round, elapsed: 0 });

  useLayoutEffect(() => {
    const svg = svgRef.current!;
    const state = previous.current;
    const reveal = Boolean(
      !waiting &&
      imageId &&
      state.waiting &&
      state.round !== undefined &&
      round === state.round + 1,
    );
    if (waiting && (!state.waiting || state.round !== round)) state.elapsed = 0;
    state.waiting = waiting;
    state.round = round;

    if (!waiting && !reveal) {
      svg.style.visibility = "hidden";
      return;
    }

    const paint = createGalaxyPainter(svg);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const image = reveal ? svg.parentElement?.querySelector("img") : null;
    let revealStart: number | null = null;
    let finished = false;
    let frame = 0;
    let last = performance.now();

    function tick(now: number) {
      state.elapsed +=
        Math.min(0.1, Math.max(0, (now - last) / 1000)) * galaxy.speed;
      last = now;
      if (reveal && image?.complete && !image.naturalWidth) {
        finished = true;
        svg!.style.visibility = "hidden";
        return;
      }
      if (reveal && revealStart === null && image?.complete) {
        revealStart = state.elapsed;
      }
      if (
        revealStart !== null &&
        state.elapsed >= revealStart + galaxy.duration
      ) {
        finished = true;
        svg!.style.visibility = "hidden";
        return;
      }
      paint(state.elapsed, revealStart);
      frame = requestAnimationFrame(tick);
    }

    function updateMotion() {
      cancelAnimationFrame(frame);
      if (motion.matches && reveal) finished = true;
      svg!.style.visibility = finished ? "hidden" : "visible";
      if (finished) return;
      if (motion.matches) {
        if (waiting) paint(3, null);
      } else {
        paint(state.elapsed, revealStart);
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }

    updateMotion();
    motion.addEventListener("change", updateMotion);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", updateMotion);
    };
  }, [waiting, round, imageId]);

  const id = (name: string) => `${prefix}-${name}`;
  const url = (name: string) => `url(#${id(name)})`;
  const { width, height, feather } = galaxy;
  const cx = width / 2;
  const cy = height / 2;

  return (
    <svg
      ref={svgRef}
      className="game-generation-galaxy"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      data-mask={id("waiting")}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <path
          id={id("spark")}
          d="M0 -1 Q.12 -.12 1 0 Q.12 .12 0 1 Q-.12 .12 -1 0 Q-.12 -.12 0 -1Z"
        />
        <radialGradient id={id("disk-light")}>
          <stop offset="0" stopColor="#b88ef4" stopOpacity=".19" />
          <stop offset=".40" stopColor="#9250d5" stopOpacity=".13" />
          <stop offset=".72" stopColor="#8050c8" stopOpacity=".075" />
          <stop offset="1" stopColor="#8050c8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id("core-light")}>
          <stop offset="0" stopColor="#ffe3a2" stopOpacity=".23" />
          <stop offset=".35" stopColor="#c6a1fb" stopOpacity=".17" />
          <stop offset="1" stopColor="#9250d5" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id("dust-light")}>
          <stop offset="0" stopColor="#b88ef4" stopOpacity=".22" />
          <stop offset=".40" stopColor="#a77be3" stopOpacity=".10" />
          <stop offset="1" stopColor="#9250d5" stopOpacity="0" />
        </radialGradient>
        <filter
          id={id("mist")}
          x="-285"
          y="-260"
          width="570"
          height="520"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="6.5" />
        </filter>
        <filter
          id={id("feather")}
          x="-250"
          y="-250"
          width="1248"
          height="846"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation={feather} />
        </filter>
        <mask
          id={id("waiting")}
          x="0"
          y="0"
          width={width}
          height={height}
          maskUnits="userSpaceOnUse"
          style={{ maskType: "luminance" }}
        >
          <rect width={width} height={height} fill="white" />
          <g fill="black" filter={url("feather")}>
            <ellipse
              data-galaxy-layer="openingCore"
              cx={cx}
              cy={cy}
              rx="0"
              ry="0"
              transform={`rotate(${galaxy.roll - 180} ${cx} ${cy})`}
            />
            <path data-galaxy-layer="tail" />
            <path data-galaxy-arm="" />
            <path data-galaxy-arm="" />
          </g>
          <rect
            data-galaxy-layer="finish"
            width={width}
            height={height}
            fill="black"
            opacity="0"
          />
        </mask>
      </defs>
      <g data-galaxy-layer="backdrop">
        <rect width={width} height={height} fill="#2b1d42" />
        <g data-galaxy-layer="halo">
          <ellipse data-galaxy-layer="disk" rx="254" fill={url("disk-light")} />
          <ellipse rx="63" ry="32" fill={url("core-light")} />
        </g>
        <g data-galaxy-layer="bands">
          <g filter={url("mist")}>
            {[0, 1, 2, 3].map((i) => (
              <path
                key={i}
                data-galaxy-mist=""
                fill={i < 2 ? "#b18be8" : "#9675d1"}
                opacity={i < 2 ? ".17" : ".105"}
              />
            ))}
          </g>
          {dustGlows.map((glow, i) => (
            <ellipse
              key={i}
              data-galaxy-glow=""
              rx={glow.radius}
              ry={glow.radius * 0.54}
              fill={url("dust-light")}
            />
          ))}
        </g>
        {particles.map((particle) => (
          <use
            key={particle.id}
            data-galaxy-star=""
            href={`#${id("spark")}`}
            fill={particle.color}
          />
        ))}
        <use data-galaxy-layer="core" href={`#${id("spark")}`} fill="#ffdb65" />
        <g data-galaxy-layer="charge" opacity="0">
          <ellipse rx="82" ry="32" fill={url("core-light")} />
          <ellipse rx="36" ry="17" fill={url("core-light")} />
        </g>
      </g>
    </svg>
  );
});
