import { type FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useConsumeMagicLink, useLogin } from "@/api/auth";
import { FormField } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { AuthCard, FormError, Notice, safeNext } from "./shared";

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || "0x4AAAAAAGkd8QvqSkRZKDcc";

type TurnstileOptions = {
  sitekey: string;
  action: string;
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": () => void;
};

type TurnstileAPI = {
  render: (container: HTMLElement, options: TurnstileOptions) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileAPI;
  }
}

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [remember, setRemember] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const login = useLogin();
  const consume = useConsumeMagicLink();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token");
  const turnstileContainer = useRef<HTMLDivElement>(null);
  const turnstileWidgetId = useRef<string | null>(null);

  useEffect(() => {
    const container = turnstileContainer.current;
    if (!container) return;

    let disposed = false;
    const renderWidget = () => {
      if (disposed || !window.turnstile || turnstileWidgetId.current) return;
      turnstileWidgetId.current = window.turnstile.render(container, {
        sitekey: TURNSTILE_SITE_KEY,
        action: "login",
        callback: setCaptchaToken,
        "expired-callback": () => setCaptchaToken(""),
        "error-callback": () => setCaptchaToken(""),
      });
    };

    let script = document.querySelector<HTMLScriptElement>("script[data-turnstile]");
    let onScriptLoad: (() => void) | null = null;
    if (window.turnstile) {
      renderWidget();
    } else {
      if (!script) {
        script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = false;
        script.dataset.turnstile = "true";
      }
      const onLoad = () => {
        script?.setAttribute("data-turnstile-loaded", "true");
        renderWidget();
      };
      onScriptLoad = onLoad;
      script.addEventListener("load", onLoad);
      if (script.dataset.turnstileLoaded === "true") renderWidget();
      if (!script.isConnected) document.head.append(script);
    }

    return () => {
      disposed = true;
      if (onScriptLoad) script?.removeEventListener("load", onScriptLoad);
      if (turnstileWidgetId.current) {
        window.turnstile?.remove(turnstileWidgetId.current);
        turnstileWidgetId.current = null;
      }
    };
  }, []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!captchaToken) return;
    login.mutate(
      { email, remember, turnstileResponse: captchaToken },
      {
        onSettled: () => {
          setCaptchaToken("");
          if (turnstileWidgetId.current) window.turnstile?.reset(turnstileWidgetId.current);
        },
      },
    );
  }

  if (token) {
    return (
      <AuthCard title="Confirm sign-in" description="Continue to finish signing in to Reflect AR.">
        <FormError error={consume.error} />
        <Button
          size="lg"
          className="w-full"
          disabled={consume.isPending || consume.isSuccess}
          onClick={() =>
            consume.mutate(
              { token, remember: params.get("remember") === "1" },
              { onSuccess: () => navigate(safeNext(params.get("next")), { replace: true }) },
            )
          }
        >
          {consume.isPending ? <Spinner /> : "Continue to Reflect AR"}
        </Button>
        {consume.isError && (
          <p className="mt-3 text-center text-sm text-muted-foreground">
            Request a new sign-in link from the login page.
          </p>
        )}
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Sign in to Reflect AR"
      description="Enter your email and we’ll send you a secure sign-in link."
    >
      {login.isSuccess ? (
        <Notice tone="success">
          If you can access <strong>{email}</strong>, a sign-in link is on its way. Check your
          inbox.
        </Notice>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
          <FormError error={login.error} />
          <FormField
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <div ref={turnstileContainer} className="min-h-[65px]" />
          {!captchaToken && (
            <p className="-mt-4 text-xs text-muted-foreground">
              Complete the security check to continue.
            </p>
          )}
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            Remember me for 30 days
          </label>
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={login.isPending || !captchaToken}
          >
            {login.isPending && <Spinner />}
            Email me a sign-in link
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
