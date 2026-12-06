import type { ReactNode } from "react";
import { Link, Navigate, Outlet, useLocation, useNavigate, useRouteError } from "react-router";
import { useLogout, useMe, useResendVerification } from "../api/auth";
import { errorMessage } from "../api/client";
import { Button, buttonClass, FullPageSpinner, Logo } from "../components/ui";

/** Renders child routes only for logged-in users; otherwise redirects to /login. */
export function RequireAuth() {
  const { data: user, isPending } = useMe();
  const location = useLocation();
  if (isPending) return <FullPageSpinner />;
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return <Outlet />;
}

/** Renders child routes only for logged-out users; otherwise goes to the dashboard. */
export function RequireGuest() {
  const { data: user, isPending } = useMe();
  const location = useLocation();
  if (isPending) return <FullPageSpinner />;
  // A password reset link must work even if some other session is active.
  if (user && location.pathname !== "/reset-password") return <Navigate to="/projects" replace />;
  return <Outlet />;
}

export function AppLayout() {
  return (
    <div className="flex min-h-full flex-col">
      <AppHeader />
      <VerifyEmailBanner />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}

export function AppHeader({ children }: { children?: ReactNode }) {
  const { data: user } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  return (
    <header className="no-print border-b border-zinc-200 bg-white">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Logo to={user ? "/projects" : "/"} />
        <div className="flex-1">{children}</div>
        {user && (
          <div className="flex items-center gap-3 text-sm">
            <Link to="/markers" className="text-zinc-600 hover:text-zinc-900">
              Markers
            </Link>
            <span className="hidden text-zinc-500 sm:inline">{user.email}</span>
            <Button
              variant="ghost"
              size="sm"
              loading={logout.isPending}
              onClick={() => logout.mutate(undefined, { onSettled: () => navigate("/") })}
            >
              Log out
            </Button>
          </div>
        )}
      </div>
    </header>
  );
}

export function VerifyEmailBanner() {
  const { data: user } = useMe();
  const resend = useResendVerification();
  if (!user || user.emailVerified) return null;
  return (
    <div className="no-print border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-900">
      Confirm your email address to publish projects. We sent a link to{" "}
      <strong>{user.email}</strong>.{" "}
      {resend.isSuccess ? (
        <span className="font-medium">New link sent.</span>
      ) : (
        <button
          type="button"
          className="font-medium underline underline-offset-2 disabled:opacity-50"
          disabled={resend.isPending}
          onClick={() => resend.mutate()}
        >
          Resend link
        </button>
      )}
      {resend.isError && <span className="ml-2 text-red-700">{errorMessage(resend.error)}</span>}
    </div>
  );
}

export function AuthLayout() {
  return (
    <div className="flex min-h-full flex-col items-center justify-center px-4 py-12">
      <div className="mb-8">
        <Logo />
      </div>
      <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-sm ring-1 ring-zinc-200 sm:p-8">
        <Outlet />
      </div>
    </div>
  );
}

export function RouteError({ notFound }: { notFound?: boolean }) {
  const error = useRouteError();
  const isNotFound = notFound || (error as { status?: number } | undefined)?.status === 404;
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-semibold">
        {isNotFound ? "Page not found" : "Something went wrong"}
      </h1>
      {!isNotFound && error != null && (
        <p className="max-w-md text-sm text-zinc-500">{errorMessage(error)}</p>
      )}
      <Link to="/" className={buttonClass("secondary")}>
        Go home
      </Link>
    </div>
  );
}
