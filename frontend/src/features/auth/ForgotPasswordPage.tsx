import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { useForgotPassword } from "../../api/auth";
import { Alert, Button, TextField } from "../../components/ui";
import { FormError } from "./shared";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const forgot = useForgotPassword();

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    forgot.mutate(email);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <div>
        <h1 className="text-xl font-semibold">Reset your password</h1>
        <p className="mt-1 text-sm text-zinc-500">We'll email you a link to choose a new one.</p>
      </div>
      {forgot.isSuccess ? (
        <Alert tone="success">
          If an account exists for <strong>{email}</strong>, a reset link is on its way. It expires
          in 1 hour.
        </Alert>
      ) : (
        <>
          <FormError error={forgot.error} />
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" className="w-full" loading={forgot.isPending}>
            Send reset link
          </Button>
        </>
      )}
      <p className="text-center text-sm">
        <Link to="/login" className="text-brand-700 hover:underline">
          Back to log in
        </Link>
      </p>
    </form>
  );
}
