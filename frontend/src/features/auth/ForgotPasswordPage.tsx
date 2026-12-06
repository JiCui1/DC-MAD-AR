import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { useForgotPassword } from "@/api/auth";
import { FormField } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { AuthCard, FormError, Notice } from "./shared";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const forgot = useForgotPassword();

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    forgot.mutate(email);
  }

  return (
    <AuthCard
      title="Reset your password"
      description="We'll email you a link to choose a new one."
      footer={
        <Link
          to="/login"
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Back to log in
        </Link>
      }
    >
      {forgot.isSuccess ? (
        <Notice tone="success">
          If an account exists for <strong className="font-medium">{email}</strong>, a reset link is
          on its way. It expires in 1 hour.
        </Notice>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
          <FormError error={forgot.error} />
          <FormField
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" size="lg" className="w-full" disabled={forgot.isPending}>
            {forgot.isPending && <Spinner />}
            Send reset link
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
