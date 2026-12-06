import { type FormEvent, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useResetPassword } from "../../api/auth";
import { Alert, Button, buttonClass, TextField } from "../../components/ui";
import { FormError, fieldErrors } from "./shared";

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const reset = useResetPassword();
  const fields = fieldErrors(reset.error);

  if (!token) {
    return <Alert>This reset link is incomplete. Request a new one from the login page.</Alert>;
  }

  if (reset.isSuccess) {
    return (
      <div className="space-y-5">
        <Alert tone="success">
          Your password has been changed. You've been signed out everywhere.
        </Alert>
        <Link to="/login" className={buttonClass("primary", "md", "w-full")}>
          Log in
        </Link>
      </div>
    );
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    reset.mutate({ token, password });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <h1 className="text-xl font-semibold">Choose a new password</h1>
      <FormError error={reset.error} />
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        required
        minLength={8}
        value={password}
        error={fields.password}
        hint="At least 8 characters."
        onChange={(e) => setPassword(e.target.value)}
      />
      <Button type="submit" className="w-full" loading={reset.isPending}>
        Set password
      </Button>
      {reset.error != null && (
        <p className="text-center text-sm">
          <Link to="/forgot-password" className="text-brand-700 hover:underline">
            Request a new link
          </Link>
        </p>
      )}
    </form>
  );
}
