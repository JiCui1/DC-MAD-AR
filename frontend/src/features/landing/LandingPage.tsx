import { ArrowRight, Move3d, Share2, Upload } from "lucide-react";
import { Link, Navigate } from "react-router";
import { useMe } from "@/api/auth";
import { FullPageSpinner, Logo } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const steps = [
  {
    icon: Upload,
    title: "Upload",
    body: "Drop in your 3D models (.glb). No conversion or plug-ins needed.",
  },
  {
    icon: Move3d,
    title: "Place",
    body: "Pin each model to a printable marker and position it in the 3D editor.",
  },
  {
    icon: Share2,
    title: "Share",
    body: "Publish a link or QR code. Viewers open it in their phone's browser.",
  },
];

export function LandingPage() {
  const { data: user, isPending } = useMe();
  if (isPending) return <FullPageSpinner />;
  if (user) return <Navigate to="/projects" replace />;

  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <nav className="flex items-center gap-2">
            <Button asChild variant="ghost">
              <Link to="/login">Log in</Link>
            </Button>
            <Button asChild>
              <Link to="/signup">Get started</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="relative isolate overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 -top-40 -z-10 mx-auto h-[36rem] max-w-4xl opacity-60 blur-3xl"
            style={{
              background:
                "radial-gradient(closest-side at 40% 50%, color-mix(in oklch, var(--primary) 45%, transparent), transparent), radial-gradient(closest-side at 65% 55%, color-mix(in oklch, var(--brand-accent) 30%, transparent), transparent)",
            }}
          />
          <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6 sm:py-32">
            <p className="mb-4 inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground">
              Web AR · no app required
            </p>
            <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
              Augmented reality,{" "}
              <span className="bg-linear-to-r from-primary to-brand-accent bg-clip-text text-transparent">
                without the code
              </span>
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-lg text-balance text-muted-foreground">
              Reflect turns your 3D models into AR experiences that run in any phone browser.
            </p>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <Button asChild size="lg" className="h-11 px-5">
                <Link to="/signup">
                  Create your first project <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-11 px-5">
                <Link to="/markers">View markers</Link>
              </Button>
            </div>
          </div>
        </section>

        <section className="border-t bg-muted/30">
          <div className="mx-auto grid max-w-6xl gap-4 px-4 py-16 sm:grid-cols-3 sm:px-6">
            {steps.map((s, i) => (
              <Card key={s.title}>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex size-9 items-center justify-center rounded-lg border bg-background">
                    <s.icon className="size-4" />
                  </div>
                  <h2 className="font-medium">
                    <span className="text-muted-foreground">{i + 1}. </span>
                    {s.title}
                  </h2>
                  <p className="text-sm text-muted-foreground">{s.body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 text-sm text-muted-foreground sm:px-6">
          Reflect, originally built at Durham College
        </div>
      </footer>
    </div>
  );
}
