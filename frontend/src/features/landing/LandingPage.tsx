import { ArrowRight, Smartphone } from "lucide-react";
import { Link, Navigate } from "react-router";
import { useMe } from "@/api/auth";
import { FullPageSpinner, Logo } from "@/components/common";
import { Button } from "@/components/ui/button";
import { GetStarted } from "./GetStarted";
import { HeroIllustration } from "./HeroIllustration";
import { HowItWorks } from "./HowItWorks";
import { SiteFooter } from "./SiteFooter";

export function LandingPage() {
  const { data: user, isPending } = useMe();
  if (isPending) return <FullPageSpinner />;
  if (user) return <Navigate to="/projects" replace />;

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-50 border-b bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <nav className="flex items-center gap-2">
            <Button asChild variant="ghost">
              <Link to="/login">Log in</Link>
            </Button>
            <Button asChild>
              <Link to="/login">Get started</Link>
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
            <p className="mb-6 inline-flex rounded-full bg-linear-to-r from-brand-primary/60 via-border to-brand-accent/60 p-px shadow-lg shadow-brand-primary/10">
              <span className="inline-flex items-center gap-2 rounded-full bg-background/85 py-1 pr-3 pl-1 text-xs font-medium backdrop-blur">
                <span className="rounded-full bg-primary px-2 py-0.5 font-semibold text-primary-foreground">
                  Web AR
                </span>
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Smartphone className="size-3.5" aria-hidden />
                  No app required
                </span>
              </span>
            </p>
            <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
              Augmented reality,{" "}
              <span className="bg-linear-to-r from-brand-primary to-brand-accent bg-clip-text text-transparent">
                without the code
              </span>
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-lg text-balance text-muted-foreground">
              Reflect AR turns your 3D models into AR experiences that run in any phone browser.
            </p>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <Button asChild size="xl">
                <Link to="/login">
                  Create your first project <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="xl" variant="outline">
                <Link to="/markers">View markers</Link>
              </Button>
            </div>
            <HeroIllustration className="mx-auto mt-14 w-full max-w-4xl" />
          </div>
        </section>

        <HowItWorks />
        <GetStarted />
      </main>

      <SiteFooter />
    </div>
  );
}
