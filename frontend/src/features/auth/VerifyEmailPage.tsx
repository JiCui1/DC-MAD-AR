import { useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router";
import { useMe, useVerifyEmail } from "../../api/auth";
import { errorMessage } from "../../api/client";
import { Alert, buttonClass, Logo, Spinner } from "../../components/ui";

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
    <div className="flex min-h-full flex-col items-center justify-center gap-8 px-4">
      <Logo />
      <div className="w-full max-w-sm space-y-5 rounded-xl bg-white p-8 text-center shadow-sm ring-1 ring-zinc-200">
        {!token ? (
          <Alert>This confirmation link is incomplete.</Alert>
        ) : verify.isPending || verify.isIdle ? (
          <div className="flex items-center justify-center gap-2 text-zinc-500">
            <Spinner /> Confirming your email…
          </div>
        ) : verify.isSuccess ? (
          <Alert tone="success">Your email is confirmed. You can now publish projects.</Alert>
        ) : (
          <Alert>
            {errorMessage(verify.error)} You can request a new link from your dashboard.
          </Alert>
        )}
        <Link
          to={user ? "/projects" : "/login"}
          className={buttonClass("secondary", "md", "w-full")}
        >
          {user ? "Go to my projects" : "Log in"}
        </Link>
      </div>
    </div>
  );
}
