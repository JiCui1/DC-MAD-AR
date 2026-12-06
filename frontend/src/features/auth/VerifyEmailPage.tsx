import { useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router";
import { useMe, useVerifyEmail } from "@/api/auth";
import { errorMessage } from "@/api/client";
import { Logo } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { AuthCard, Notice } from "./shared";

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const verify = useVerifyEmail();
  const { data: user } = useMe();
  const started = useRef(false);

  // Tokens are single-use, so make sure StrictMode's double effect doesn't submit twice.
  useEffect(() => {
    if (token && !started.current) {
      started.current = true;
      verify.mutate(token);
    }
  }, [token, verify]);

  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-muted/30 px-4 py-12">
      <Logo className="mb-8 text-lg" />
      <div className="w-full max-w-sm">
        <AuthCard title="Email confirmation">
          <div className="flex flex-col gap-5">
            {!token ? (
              <Notice tone="error">This confirmation link is incomplete.</Notice>
            ) : verify.isPending || verify.isIdle ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Spinner /> Confirming your email…
              </div>
            ) : verify.isSuccess ? (
              <Notice tone="success">Your email is confirmed. You can now publish projects.</Notice>
            ) : (
              <Notice tone="error">
                {errorMessage(verify.error)} You can request a new link from your dashboard.
              </Notice>
            )}
            <Button asChild variant="outline" size="lg" className="w-full">
              <Link to={user ? "/projects" : "/login"}>
                {user ? "Go to my projects" : "Log in"}
              </Link>
            </Button>
          </div>
        </AuthCard>
      </div>
    </div>
  );
}
