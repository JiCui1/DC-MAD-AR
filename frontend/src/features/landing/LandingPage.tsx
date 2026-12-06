import { Link, Navigate } from "react-router";
import { useMe } from "../../api/auth";
import { buttonClass, FullPageSpinner, Logo } from "../../components/ui";

const steps = [
  { title: "Upload", body: "Drop in your 3D models (.glb). No conversion or plug-ins." },
  {
    title: "Place",
    body: "Pin each model to a printable marker and position it in the 3D editor.",
  },
  {
    title: "Share",
    body: "Publish and share a link or QR code. Viewers just open it on their phone.",
  },
];

export function LandingPage() {
  const { data: user, isPending } = useMe();
  if (isPending) return <FullPageSpinner />;
  if (user) return <Navigate to="/projects" replace />;

  return (
    <div className="min-h-full bg-gradient-to-b from-brand-50 to-white">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link to="/login" className={buttonClass("ghost")}>
            Log in
          </Link>
          <Link to="/signup" className={buttonClass("primary")}>
            Get started
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <section className="py-20 text-center sm:py-28">
          <h1 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight text-zinc-900 sm:text-6xl">
            Augmented reality, <span className="text-brand-600">without the code</span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg text-zinc-600">
            Reflect turns your 3D models into AR experiences that run in any phone browser. No app
            to install.
          </p>
          <div className="mt-10 flex justify-center gap-3">
            <Link to="/signup" className={buttonClass("primary", "md", "h-12 px-6 text-base")}>
              Create your first project
            </Link>
            <Link to="/markers" className={buttonClass("secondary", "md", "h-12 px-6 text-base")}>
              See the markers
            </Link>
          </div>
        </section>

        <section className="grid gap-6 sm:grid-cols-3">
          {steps.map((s, i) => (
            <div key={s.title} className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-zinc-200">
              <div className="flex size-8 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700">
                {i + 1}
              </div>
              <h2 className="mt-4 font-semibold">{s.title}</h2>
              <p className="mt-1 text-sm text-zinc-600">{s.body}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
