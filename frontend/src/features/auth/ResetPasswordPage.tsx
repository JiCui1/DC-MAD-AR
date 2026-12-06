import { type FormEvent, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useResetPassword } from "@/api/auth";
import { FormField } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { AuthCard, FormError, fieldErrors, Notice } from "./shared";

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const reset = useResetPassword();
  const fields = fieldErrors(reset.error);

  if (!token) {
    return (
      <AuthCard title="Link incomplete">
        <Notice tone="error">
          This reset link is incomplete. Request a new one from the login page.
        </Notice>
      </AuthCard>
    );
  }

  if (reset.isSuccess) {
    return (
      <AuthCard title="Password changed">
        <div className="flex flex-col gap-5">
          <Notice tone="success">
            Your password has been changed. You've been signed out everywhere.
          </Notice>
          <Button asChild size="lg" className="w-full">
            <Link to="/login">Log in</Link>
          </Button>
        </div>
      </AuthCard>
    );
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    reset.mutate({ token, password });
  }

  return (
    <AuthCard
      title="Choose a new password"
      footer={
        reset.error != null && (
          <Link
            to="/forgot-password"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            Request a new link
          </Link>
        )
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
        <FormError error={reset.error} />
        <FormField
          label="New password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          error={fields.password}
          description="At least 8 characters."
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" size="lg" className="w-full" disabled={reset.isPending}>
          {reset.isPending && <Spinner />}
          Set password
        </Button>
      </form>
    </AuthCard>
  );
}
