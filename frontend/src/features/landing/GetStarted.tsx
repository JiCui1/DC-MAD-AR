// Closing call to action under "How it works": what you need to try it, the
// two next steps, and a real printable marker to make it concrete.

import { ArrowRight, Globe, type LucideIcon, Smartphone, Sparkles } from "lucide-react";
import { Link } from "react-router";
import { MarkerImage } from "@/components/MarkerImage";
import { Button } from "@/components/ui/button";

const points: { icon: LucideIcon; label: string }[] = [
  { icon: Smartphone, label: "No app to install" },
  { icon: Globe, label: "Works in iPhone and Android browsers" },
  { icon: Sparkles, label: "Free to get started" },
];

export function GetStarted() {
  return (
    <section className="border-t">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-24">
        <div className="relative isolate grid items-center gap-10 overflow-hidden rounded-3xl border bg-card px-6 py-10 sm:px-10 md:grid-cols-[minmax(0,1fr)_auto] md:gap-16 md:py-14">
          <div
            aria-hidden
            className="absolute -top-24 -right-24 -z-10 size-72 rounded-full bg-brand-primary/15 blur-3xl"
          />
          <div
            aria-hidden
            className="absolute -bottom-24 -left-24 -z-10 size-72 rounded-full bg-brand-accent/10 blur-3xl"
          />

          <div>
            <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Ready to put your model on a marker?
            </h2>
            <p className="mt-3 max-w-lg text-muted-foreground">
              All you need is a <span className="font-mono text-foreground">.glb</span> file and a
              printer. Your first project takes a few minutes.
            </p>
            <ul className="mt-7 space-y-3">
              {points.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-3 text-sm font-medium">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-brand-primary/25 to-brand-accent/20 text-foreground ring-1 ring-brand-primary/30">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  {label}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="xl">
                <Link to="/login">
                  Create your first project <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="xl" variant="outline">
                <Link to="/markers">Print a marker</Link>
              </Button>
            </div>
          </div>

          <Link
            to="/markers"
            className="group mx-auto block w-fit rounded-2xl bg-white p-3 shadow-xl shadow-brand-primary/10 ring-1 ring-border transition-transform duration-300 hover:-rotate-2 hover:scale-[1.02]"
          >
            <MarkerImage
              patternUrl="/markers/hiro.patt"
              size={180}
              margin={12}
              label="Hiro marker"
            />
            <span className="mt-2 block text-center font-mono text-xs text-slate-500">
              Hiro marker · print me
            </span>
          </Link>
        </div>
      </div>
    </section>
  );
}
