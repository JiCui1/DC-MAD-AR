// Hero illustration: a printed marker on a table, and a phone whose camera view
// shows a low-poly gem spinning on that marker. Everything is projected with a
// tiny perspective camera and drawn as SVG with the theme tokens, so it follows
// light/dark mode. The marker stays black on white paper, like a real print.
// The gem spins only while visible and never when the user prefers reduced motion.

import { type CSSProperties, useEffect, useId, useRef, useState } from "react";

type Vec3 = [number, number, number];
type Pt = [number, number];

// ---- tiny 3D helpers ---------------------------------------------------------

interface Camera {
  project: (p: Vec3) => { x: number; y: number; depth: number };
  pt: (x: number, y: number, z?: number) => Pt;
}

/** World: x right, y away from the viewer along the table, z up. Angles in degrees. */
function camera(o: {
  cx: number;
  cy: number;
  focal: number;
  distance: number;
  pitch: number;
  yaw: number;
}): Camera {
  const p = (o.pitch * Math.PI) / 180;
  const w = (o.yaw * Math.PI) / 180;
  const [sp, cp, sw, cw] = [Math.sin(p), Math.cos(p), Math.sin(w), Math.cos(w)];
  const project = ([x, y, z]: Vec3) => {
    const xr = x * cw - y * sw;
    const yr = x * sw + y * cw;
    const up = yr * sp + z * cp;
    const depth = yr * cp - z * sp + o.distance;
    return { x: o.cx + (o.focal * xr) / depth, y: o.cy - (o.focal * up) / depth, depth };
  };
  return {
    project,
    pt: (x, y, z = 0) => {
      const r = project([x, y, z]);
      return [r.x, r.y];
    },
  };
}

const pts = (list: Pt[]) => list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
const quad = (c: Camera, h: number, z = 0): Pt[] => [
  c.pt(-h, -h, z),
  c.pt(h, -h, z),
  c.pt(h, h, z),
  c.pt(-h, h, z),
];
const ring = (c: Camera, r: number, n = 48): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return c.pt(Math.cos(a) * r, Math.sin(a) * r);
  });
const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function grid(cam: Camera, extent: number, step: number): [Pt, Pt][] {
  const lines: [Pt, Pt][] = [];
  for (let k = -extent; k <= extent; k += step) {
    lines.push([cam.pt(k, -extent), cam.pt(k, extent)]);
    lines.push([cam.pt(-extent, k), cam.pt(extent, k)]);
  }
  return lines;
}

// ---- the gem (a slightly stretched icosahedron) -------------------------------

const PHI = (1 + Math.sqrt(5)) / 2;
// biome-ignore format: vertex table
const ICO_V: Vec3[] = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
];
// biome-ignore format: face table
const ICO_F: [number, number, number][] = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];
const ICO_E: [number, number][] = (() => {
  const seen = new Set<string>();
  const edges: [number, number][] = [];
  for (const f of ICO_F) {
    for (let k = 0; k < 3; k++) {
      const a = f[k] as number;
      const b = f[(k + 1) % 3] as number;
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push([a, b]);
      }
    }
  }
  return edges;
})();
const LIGHT: Vec3 = (() => {
  const l: Vec3 = [-0.45, -0.55, 0.75];
  const n = Math.hypot(...l);
  return [l[0] / n, l[1] / n, l[2] / n];
})();

/** Gem vertices in world space: radius r, centred at height z, spun by angle t. */
function gemVertices(r: number, z: number, t: number): Vec3[] {
  const s = r / Math.hypot(1, PHI);
  const tilt = 0.35;
  const [ct, st, ca, sa] = [Math.cos(t), Math.sin(t), Math.cos(tilt), Math.sin(tilt)];
  return ICO_V.map(([x, y, w]) => {
    const y1 = y * ca - w * sa;
    const z1 = y * sa + w * ca;
    return [s * (x * ct - y1 * st), s * (x * st + y1 * ct), z + s * z1 * 1.12];
  });
}

function Gem({ cam, r, z, t }: { cam: Camera; r: number; z: number; t: number }) {
  const v = gemVertices(r, z, t);
  const proj = v.map((p) => cam.project(p));
  const faces = ICO_F.map((f) => {
    const [a, b, c] = f.map((i) => v[i] as Vec3) as [Vec3, Vec3, Vec3];
    const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n: Vec3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const len = Math.hypot(...n) || 1;
    n = [n[0] / len, n[1] / len, n[2] / len];
    // orient the normal outward (the gem is centred on (0, 0, z))
    const mid: Vec3 = [
      (a[0] + b[0] + c[0]) / 3,
      (a[1] + b[1] + c[1]) / 3,
      (a[2] + b[2] + c[2]) / 3 - z,
    ];
    if (n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] < 0) n = [-n[0], -n[1], -n[2]];
    const light = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    const hue = Math.round(50 + 50 * Math.max(-1, Math.min(1, n[0] - n[1] * 0.5)));
    const lit = Math.round(58 + 42 * light);
    return {
      key: f.join("-"),
      depth: f.reduce((s, i) => s + (proj[i]?.depth ?? 0), 0) / 3,
      points: f.map((i) => [proj[i]?.x ?? 0, proj[i]?.y ?? 0] as Pt),
      fill: `color-mix(in oklch, color-mix(in oklch, var(--brand-primary) ${hue}%, var(--brand-accent)) ${lit}%, black)`,
      shine: light > 0.85,
    };
  });
  // Painter's algorithm: the gem is convex, so far-to-near is enough.
  faces.sort((a, b) => b.depth - a.depth);

  return (
    <g strokeLinejoin="round">
      {faces.map((f) => (
        <polygon
          key={f.key}
          points={pts(f.points)}
          style={{ fill: f.fill }}
          stroke="white"
          strokeOpacity={f.shine ? 0.6 : 0.16}
          strokeWidth={1}
        />
      ))}
    </g>
  );
}

function GemWireframe({ cam, r, z, t }: { cam: Camera; r: number; z: number; t: number }) {
  const v = gemVertices(r, z, t).map((p) => cam.project(p));
  return (
    <g
      className="stroke-brand-primary"
      strokeWidth={1.2}
      strokeDasharray="3 4"
      strokeLinecap="round"
    >
      {ICO_E.map(([a, b]) => (
        <line key={`${a}-${b}`} x1={v[a]?.x} y1={v[a]?.y} x2={v[b]?.x} y2={v[b]?.y} />
      ))}
    </g>
  );
}

// ---- marker -------------------------------------------------------------------

// A 5×5 glyph inside the marker, loosely an "R".
const GLYPH = ["11100", "10010", "11100", "10100", "10010"];

function Marker({ cam, paper, border }: { cam: Camera; paper: number; border: number }) {
  const inner = border / 2;
  // keep a white margin between the frame and the glyph so it reads clearly
  const glyph = inner * 0.72;
  const cell = (glyph * 2) / 5;
  return (
    <g strokeLinejoin="round">
      <polygon
        points={pts(quad(cam, paper))}
        fill="#ffffff"
        stroke="#000000"
        strokeOpacity={0.12}
      />
      <polygon points={pts(quad(cam, border))} fill="#000000" />
      <polygon points={pts(quad(cam, inner))} fill="#ffffff" />
      {GLYPH.flatMap((row, r) =>
        [...row].map((on, c) => {
          if (on !== "1") return null;
          const x0 = -glyph + c * cell;
          const y0 = glyph - (r + 1) * cell;
          return (
            <polygon
              // biome-ignore lint/suspicious/noArrayIndexKey: static glyph
              key={`${r}-${c}`}
              points={pts([
                cam.pt(x0, y0),
                cam.pt(x0 + cell, y0),
                cam.pt(x0 + cell, y0 + cell),
                cam.pt(x0, y0 + cell),
              ])}
              fill="#000000"
              stroke="#000000"
              strokeWidth={0.8}
            />
          );
        }),
      )}
    </g>
  );
}

// ---- animation clock ----------------------------------------------------------

/** Seconds since mount, ticking only while `ref` is on screen and motion is allowed. */
function useClock<T extends Element>(fps = 30) {
  const ref = useRef<T>(null);
  const [t, setT] = useState(0.8);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let last = 0;
    const start = performance.now() - 800;
    const tick = (now: number) => {
      if (now - last >= 1000 / fps) {
        last = now;
        setT((now - start) / 1000);
      }
      raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (e?.isIntersecting) raf = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [fps]);
  return [ref, t] as const;
}

// ---- scene --------------------------------------------------------------------

const PAPER = 125;
const BORDER = 95;
const GEM_R = 78;
const GEM_Z = 112;

// The real table, seen from slightly above.
const TABLE = camera({ cx: 330, cy: 425, focal: 1500, distance: 1700, pitch: 58, yaw: -32 });
// The phone's camera view (coordinates local to the phone group).
const SCREEN = camera({ cx: 0, cy: 92, focal: 450, distance: 900, pitch: 50, yaw: -32 });
const PHONE = { x: 735, y: 300, rot: 6 };

export function HeroIllustration({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  const id = (name: string) => `${uid}-${name}`;
  const [ref, t] = useClock<SVGSVGElement>();
  const spin = t * 0.6;
  const bob = Math.sin(t * 1.6) * 6;
  const gemZ = GEM_Z + bob;

  // table: paper corners and the light cone from the phone
  const paper = quad(TABLE, PAPER);
  const xs = paper.map((c) => c[0]);
  const left = paper[xs.indexOf(Math.min(...xs))] as Pt;
  const right = paper[xs.indexOf(Math.max(...xs))] as Pt;
  const far = paper.reduce((m, c) => (c[1] < m[1] ? c : m));
  const lens: Pt = [672, 148];

  // screen: tracking brackets, scan band range, label anchor
  const tracked = quad(SCREEN, PAPER + 10);
  const markerQuad = quad(SCREEN, BORDER);
  const brackets = tracked.map((c, i) => {
    const prev = tracked[(i + 3) % 4] as Pt;
    const next = tracked[(i + 1) % 4] as Pt;
    return [lerp(c, prev, 0.2), c, lerp(c, next, 0.2)];
  });
  const markerYs = markerQuad.map((p) => p[1]);
  const scanTop = Math.min(...markerYs) - 30;
  const scanTravel = Math.max(...markerYs) - Math.min(...markerYs) + 30;
  const anchor = SCREEN.project([GEM_R * 0.55, 0, gemZ + GEM_R * 0.6]);

  return (
    <svg
      ref={ref}
      viewBox="0 40 1000 540"
      role="img"
      aria-label="A phone pointed at a printed marker shows a 3D gem spinning on top of the marker"
      className={className}
    >
      <defs>
        <radialGradient id={id("fade")} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id={id("tableMask")}>
          <ellipse cx="380" cy="430" rx="430" ry="170" fill={`url(#${id("fade")})`} />
        </mask>
        <mask id={id("screenMask")}>
          <ellipse cx="0" cy="90" rx="160" ry="200" fill={`url(#${id("fade")})`} />
        </mask>
        <linearGradient
          id={id("cone")}
          gradientUnits="userSpaceOnUse"
          x1={lens[0]}
          y1={lens[1]}
          x2={far[0]}
          y2={left[1]}
        >
          <stop offset="0" style={{ stopColor: "var(--brand-accent)" }} stopOpacity="0.5" />
          <stop offset="1" style={{ stopColor: "var(--brand-primary)" }} stopOpacity="0.03" />
        </linearGradient>
        <linearGradient id={id("frame")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--brand-primary)" }} />
          <stop offset="0.5" style={{ stopColor: "var(--border)" }} />
          <stop offset="1" style={{ stopColor: "var(--brand-accent)" }} />
        </linearGradient>
        <linearGradient id={id("feed")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--background)" }} />
          <stop offset="0.55" style={{ stopColor: "var(--muted)" }} />
          <stop offset="1" style={{ stopColor: "var(--background)" }} />
        </linearGradient>
        <linearGradient id={id("glare")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="white" stopOpacity="0.12" />
          <stop offset="0.4" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id("scan")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--brand-accent)" }} stopOpacity="0" />
          <stop offset="0.85" style={{ stopColor: "var(--brand-accent)" }} stopOpacity="0.4" />
          <stop offset="1" style={{ stopColor: "var(--brand-accent)" }} stopOpacity="0.9" />
        </linearGradient>
        <filter id={id("blur")} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="10" />
        </filter>
        <filter id={id("shadow")} x="-40%" y="-30%" width="180%" height="170%">
          <feDropShadow dx="0" dy="24" stdDeviation="22" floodColor="black" floodOpacity="0.4" />
        </filter>
        <clipPath id={id("screen")}>
          <rect x="-104" y="-219" width="208" height="438" rx="30" />
        </clipPath>
        <clipPath id={id("marker")}>
          <polygon points={pts(markerQuad)} />
        </clipPath>
      </defs>

      {/* ---- the real table ---- */}
      <g mask={`url(#${id("tableMask")})`} className="stroke-border" strokeWidth="1">
        {grid(TABLE, 420, 60).map(([a, b], i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static grid
          <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
        ))}
      </g>
      <polygon
        points={pts(paper)}
        fill="black"
        opacity="0.3"
        filter={`url(#${id("blur")})`}
        transform="translate(4 12)"
      />
      <Marker cam={TABLE} paper={PAPER} border={BORDER} />
      {/* only a ghost here: you need the phone to see the object */}
      <g opacity="0.4">
        <GemWireframe cam={TABLE} r={GEM_R} z={gemZ} t={spin} />
      </g>

      {/* light cone from the phone's camera */}
      <polygon points={pts([lens, left, far, right])} fill={`url(#${id("cone")})`} />

      {/* ---- phone ---- */}
      <g transform={`translate(${PHONE.x} ${PHONE.y}) rotate(${PHONE.rot})`}>
        <rect x="-119" y="-130" width="4" height="30" rx="2" className="fill-border" />
        <rect x="-119" y="-86" width="4" height="52" rx="2" className="fill-border" />
        <rect x="115" y="-110" width="4" height="70" rx="2" className="fill-border" />
        <rect
          x="-116"
          y="-231"
          width="232"
          height="462"
          rx="40"
          fill={`url(#${id("frame")})`}
          filter={`url(#${id("shadow")})`}
        />
        <rect x="-114" y="-229" width="228" height="458" rx="38" className="fill-card" />

        <g clipPath={`url(#${id("screen")})`}>
          <rect x="-104" y="-219" width="208" height="438" fill={`url(#${id("feed")})`} />
          <g mask={`url(#${id("screenMask")})`} className="stroke-border" strokeWidth="1">
            {grid(SCREEN, 480, 80).map(([a, b], i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: static grid
              <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
            ))}
          </g>

          <Marker cam={SCREEN} paper={PAPER} border={BORDER} />

          {/* scan band sweeping the marker */}
          <g clipPath={`url(#${id("marker")})`}>
            <rect
              x="-130"
              y={scanTop}
              width="260"
              height="30"
              fill={`url(#${id("scan")})`}
              className="motion-safe:animate-[hero-scan_3.2s_ease-in-out_infinite] motion-reduce:hidden"
              style={{ "--scan-travel": `${scanTravel}px` } as CSSProperties}
            />
          </g>

          {/* ripples + glow where the object meets the marker */}
          {[0, 1].map((k) => (
            <polygon
              key={k}
              points={pts(ring(SCREEN, 72))}
              fill="none"
              className="stroke-brand-accent motion-safe:animate-[hero-ripple_2.8s_ease-out_infinite] motion-reduce:hidden"
              strokeWidth="1.5"
              style={{
                transformBox: "fill-box",
                transformOrigin: "center",
                animationDelay: `${k * 1.4}s`,
              }}
            />
          ))}
          <polygon
            points={pts(ring(SCREEN, 58 - bob))}
            className="fill-brand-primary"
            opacity="0.6"
            filter={`url(#${id("blur")})`}
          />

          {/* tracking brackets */}
          <g
            fill="none"
            className="stroke-brand-accent"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {brackets.map((b, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: four fixed corners
              <polyline key={i} points={pts(b)} />
            ))}
          </g>

          <Gem cam={SCREEN} r={GEM_R} z={gemZ} t={spin} />

          {/* spatial label pinned to the object */}
          <g>
            <circle cx={anchor.x} cy={anchor.y} r="2.5" className="fill-foreground" />
            <line
              x1={anchor.x}
              y1={anchor.y}
              x2={anchor.x + 22}
              y2={anchor.y - 26}
              className="stroke-foreground"
              strokeOpacity="0.55"
            />
            <g transform={`translate(${anchor.x + 14} ${anchor.y - 52})`}>
              <rect
                width="70"
                height="26"
                rx="8"
                className="fill-background stroke-border"
                opacity="0.92"
              />
              <text
                x="10"
                y="17"
                className="fill-foreground"
                fontSize="11"
                fontWeight="600"
                fontFamily="var(--font-mono)"
              >
                gem.glb
              </text>
            </g>
          </g>

          {/* status pill */}
          <g transform="translate(0 -168)">
            <rect
              x="-62"
              y="-14"
              width="124"
              height="28"
              rx="14"
              className="fill-background"
              opacity="0.85"
            />
            <circle cx="-43" cy="0" r="4" className="fill-brand-accent motion-safe:animate-pulse" />
            <text
              x="-32"
              y="4.5"
              className="fill-foreground"
              fontSize="12"
              fontWeight="600"
              fontFamily="var(--font-sans)"
            >
              Marker found
            </text>
          </g>

          {/* glass glare */}
          <rect x="-104" y="-219" width="208" height="438" fill={`url(#${id("glare")})`} />
        </g>
        <rect x="-32" y="-210" width="64" height="18" rx="9" className="fill-background" />
      </g>
    </svg>
  );
}
