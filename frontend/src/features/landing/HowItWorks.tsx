// "How it works" timeline on the landing page: three steps along a glowing
// rail, text on one side and a miniature of the real UI on the other.

import { Check, Link2, type LucideIcon, Move3d, Share2, Upload } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface Step {
  icon: LucideIcon;
  title: string;
  highlight: string;
  body: string;
  visual: ReactNode;
}

const steps: Step[] = [
  {
    icon: Upload,
    title: "Upload",
    highlight: ".glb model",
    body: "Start with a 3D model—no conversion or plug-ins needed.",
    visual: <UploadVisual />,
  },
  {
    icon: Move3d,
    title: "Place it on a marker",
    highlight: "printable marker",
    body: "Choose a marker, then position and scale your model in the 3D editor.",
    visual: <TransformVisual />,
  },
  {
    icon: Share2,
    title: "Publish and share",
    highlight: "link or QR code",
    body: "Viewers open your experience in a compatible phone browser.",
    visual: <ShareVisual />,
  },
];

export function HowItWorks() {
  return (
    <section className="relative isolate overflow-hidden border-t">
      {/* dot grid, faded at the edges, plus two soft glows */}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]"
      />
      <div
        aria-hidden
        className="absolute top-1/3 -left-40 -z-10 size-[28rem] rounded-full bg-brand-primary/10 blur-3xl"
      />
      <div
        aria-hidden
        className="absolute -right-40 bottom-0 -z-10 size-[28rem] rounded-full bg-brand-accent/10 blur-3xl"
      />

      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
        <div className="mb-14 text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-brand-primary/30 bg-brand-primary/10 px-3 py-1 font-mono text-[11px] font-semibold tracking-widest text-brand-primary uppercase">
            <span className="size-1.5 animate-pulse rounded-full bg-brand-primary" />
            How it works
          </span>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            From 3D model to AR in{" "}
            <span className="bg-linear-to-r from-brand-primary to-brand-accent bg-clip-text text-transparent">
              three steps
            </span>
          </h2>
          <p className="mt-3 text-sm text-muted-foreground sm:text-base">
            Create it once. Share it with anyone who has a camera-ready browser.
          </p>
        </div>

        <ol className="relative space-y-12 sm:space-y-24">
          <Rail />
          {steps.map((s, i) => (
            <StepRow key={s.title} step={s} index={i} />
          ))}
        </ol>
      </div>
    </section>
  );
}

/** The vertical line: a gradient core, a blurred glow and a travelling light pulse. */
function Rail() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute top-6 bottom-6 left-[19px] w-px sm:left-1/2 sm:-translate-x-1/2"
    >
      <div className="absolute inset-0 bg-linear-to-b from-brand-primary/0 via-brand-primary to-brand-accent/0" />
      <div className="absolute inset-y-0 -left-1 w-[9px] bg-linear-to-b from-brand-primary/0 via-brand-primary/40 to-brand-accent/0 blur-sm" />
      <div className="absolute -left-[3px] h-24 w-[7px] rounded-full bg-linear-to-b from-transparent via-brand-accent to-transparent blur-[2px] motion-safe:animate-[rail-pulse_4.5s_ease-in-out_infinite] motion-reduce:hidden" />
    </div>
  );
}

function StepRow({ step: s, index: i }: { step: Step; index: number }) {
  const [ref, visible] = useInView<HTMLLIElement>();
  // Text and miniature swap sides of the rail on each row (desktop only).
  const textLeft = i % 2 === 0;
  const n = String(i + 1).padStart(2, "0");

  return (
    <li
      ref={ref}
      className={cn(
        "relative grid grid-cols-[40px_minmax(0,1fr)] gap-x-4 gap-y-5 sm:grid-cols-[minmax(0,1fr)_88px_minmax(0,1fr)] sm:items-center sm:gap-0",
        "transition-all duration-700 ease-out motion-reduce:transition-none",
        visible
          ? "translate-y-0 opacity-100"
          : "translate-y-8 opacity-0 motion-reduce:translate-y-0 motion-reduce:opacity-100",
      )}
    >
      {/* node on the rail */}
      <div className="relative z-10 row-span-2 sm:col-start-2 sm:row-span-1 sm:row-start-1 sm:mx-auto">
        <span
          aria-hidden
          className="absolute inset-0 rounded-full bg-brand-primary/40 blur-md motion-safe:animate-pulse"
        />
        <span className="relative flex size-10 items-center justify-center rounded-full bg-linear-to-br from-brand-primary to-brand-accent p-px shadow-lg shadow-brand-primary/30">
          <span className="flex size-full items-center justify-center rounded-full bg-background font-mono text-sm font-bold">
            <span className="bg-linear-to-br from-brand-primary to-brand-accent bg-clip-text text-transparent">
              {i + 1}
            </span>
          </span>
        </span>
      </div>

      {/* text: hugs the rail on desktop */}
      <div
        className={cn(
          "sm:row-start-1",
          textLeft ? "sm:col-start-1 sm:pr-10 sm:text-right" : "sm:col-start-3 sm:pl-10",
        )}
      >
        <div
          className={cn(
            "flex items-center gap-2 font-mono text-xs font-semibold tracking-widest text-brand-primary uppercase",
            textLeft && "sm:flex-row-reverse",
          )}
        >
          <s.icon className="size-4" />
          <span>Step {n}</span>
          <span className="text-muted-foreground/60">·</span>
          <span className="text-muted-foreground">{s.highlight}</span>
        </div>
        <h3 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">{s.title}</h3>
        <p
          className={cn(
            "mt-2 max-w-sm text-sm leading-relaxed text-pretty text-muted-foreground sm:text-base",
            textLeft && "sm:ml-auto",
          )}
        >
          {s.body}
        </p>
      </div>

      {/* the product miniature, floating on the other side */}
      <div
        className={cn(
          "col-start-2 sm:row-start-1",
          textLeft ? "sm:col-start-3 sm:pl-10" : "sm:col-start-1 sm:pr-10",
        )}
      >
        <div className={cn("group relative max-w-sm", !textLeft && "sm:ml-auto")}>
          <div
            aria-hidden
            className="absolute -inset-6 -z-10 rounded-full bg-linear-to-br from-brand-primary/20 to-brand-accent/15 opacity-70 blur-2xl transition-opacity duration-500 group-hover:opacity-100"
          />
          <div className="rounded-xl border bg-card/80 p-3 shadow-xl shadow-brand-primary/5 backdrop-blur transition-transform duration-300 group-hover:-translate-y-1">
            {s.visual}
          </div>
        </div>
      </div>
    </li>
  );
}

// ---- miniatures of the product UI ------------------------------------------

function UploadVisual() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-primary/15 font-mono text-[10px] font-bold text-brand-primary">
        GLB
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between font-mono text-xs">
          <span className="truncate">astronaut.glb</span>
          <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <Check className="size-3" /> 2.4 MB
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full w-full origin-left rounded-full bg-linear-to-r from-brand-primary to-brand-accent motion-safe:animate-[fill-bar_2.8s_ease-out_infinite]" />
        </div>
      </div>
    </div>
  );
}

function TransformVisual() {
  const axes = [
    { axis: "x", value: "0.00", color: "text-red-500 dark:text-red-400" },
    { axis: "y", value: "0.50", color: "text-emerald-600 dark:text-emerald-400" },
    { axis: "z", value: "0.00", color: "text-blue-500 dark:text-blue-400" },
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {axes.map((a) => (
        <div
          key={a.axis}
          className="flex items-center gap-1.5 rounded-md border bg-card px-2 py-1.5 font-mono text-xs"
        >
          <span className={cn("font-semibold uppercase", a.color)}>{a.axis}</span>
          <span className="tabular-nums">{a.value}</span>
        </div>
      ))}
    </div>
  );
}

// A fixed 7×7 pattern that reads as "QR code" at a glance.
const qr = ["1110111", "1010101", "1110111", "0001000", "1101011", "1011101", "1110110"];

function ShareVisual() {
  return (
    <div className="flex items-center gap-3">
      <div className="grid shrink-0 grid-cols-7 gap-px rounded-md bg-white p-1.5">
        {qr.flatMap((row, r) =>
          [...row].map((cell, c) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: static grid
              key={`${r}-${c}`}
              className={cn("size-1", cell === "1" ? "bg-black" : "bg-white")}
            />
          )),
        )}
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border bg-card px-2.5 py-1.5 font-mono text-xs">
        <Link2 className="size-3.5 shrink-0 text-brand-primary" />
        <span className="truncate text-muted-foreground">
          reflect.app/v/<span className="text-foreground">k3x9q2</span>
        </span>
      </div>
    </div>
  );
}

/** True once the element has scrolled into view (stays true). */
function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.2, rootMargin: "0px 0px -10% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, visible] as const;
}
