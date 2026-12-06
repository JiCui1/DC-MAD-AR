import { LogOut, MailWarning, Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import type { ReactNode } from "react";
import {
  Link,
  Navigate,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useRouteError,
} from "react-router";
import { toast } from "sonner";
import { useLogout, useMe, useResendVerification } from "@/api/auth";
import { errorMessage } from "@/api/client";
import { FullPageSpinner, Logo } from "@/components/common";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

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
    <div className="flex min-h-full flex-col bg-muted/30">
      <AppHeader />
      <VerifyEmailBanner />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}

const navItems = [
  { to: "/projects", label: "Projects" },
  { to: "/markers", label: "Markers" },
];

export function AppHeader() {
  const { data: user } = useMe();
  return (
    <header className="no-print sticky top-0 z-30 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Logo to={user ? "/projects" : "/"} />
        {user && (
          <nav className="flex items-center gap-1 text-sm">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    "rounded-md px-3 py-1.5 transition-colors",
                    isActive
                      ? "bg-muted font-medium text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}
        <div className="ml-auto">{user && <AccountMenu email={user.email} />}</div>
      </div>
    </header>
  );
}

export function AccountMenu({ email }: { email: string }) {
  const logout = useLogout();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="rounded-full" aria-label="Account menu">
          <Avatar className="size-8">
            <AvatarFallback className="text-xs font-medium uppercase">
              {email.slice(0, 2)}
            </AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="truncate font-normal text-muted-foreground">
          {email}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Moon />
            Theme
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
              <DropdownMenuRadioItem value="dark">
                <Moon /> Dark
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="light">
                <Sun /> Light
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="system">
                <Monitor /> System
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => logout.mutate(undefined, { onSettled: () => navigate("/") })}
        >
          <LogOut />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function VerifyEmailBanner() {
  const { data: user } = useMe();
  const resend = useResendVerification();
  if (!user || user.emailVerified) return null;
  return (
    <div className="no-print border-b bg-amber-50 text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm sm:px-6">
        <MailWarning className="size-4 shrink-0" />
        <span>
          Confirm your email address to publish projects. We sent a link to{" "}
          <strong className="font-medium">{user.email}</strong>.
        </span>
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0 text-amber-900 underline dark:text-amber-200"
          disabled={resend.isPending || resend.isSuccess}
          onClick={() =>
            resend.mutate(undefined, {
              onSuccess: () => toast.success("Confirmation email sent"),
              onError: (err) => toast.error(errorMessage(err)),
            })
          }
        >
          {resend.isSuccess ? "Sent" : "Resend link"}
        </Button>
      </div>
    </div>
  );
}

export function AuthLayout() {
  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-muted/30 px-4 py-12">
      <Logo className="mb-8 text-lg" />
      <div className="w-full max-w-sm">
        <Outlet />
      </div>
    </div>
  );
}

export function CenteredMessage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {children}
    </div>
  );
}

export function RouteError({ notFound }: { notFound?: boolean }) {
  const error = useRouteError();
  const isNotFound = notFound || (error as { status?: number } | undefined)?.status === 404;
  return (
    <CenteredMessage title={isNotFound ? "Page not found" : "Something went wrong"}>
      {!isNotFound && error != null && (
        <p className="max-w-md text-sm text-muted-foreground">{errorMessage(error)}</p>
      )}
      <Button asChild variant="outline" className="mt-2">
        <Link to="/">Go home</Link>
      </Button>
    </CenteredMessage>
  );
}
