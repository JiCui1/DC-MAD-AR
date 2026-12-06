import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useSignup } from "@/api/auth";
import { FormField } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { AuthCard, FormError, fieldErrors } from "./shared";

export function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const signup = useSignup();
  const navigate = useNavigate();
  const fields = fieldErrors(signup.error);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    signup.mutate(
      { email, password },
      { onSuccess: () => navigate("/projects", { replace: true }) },
    );
  }

  return (
    <AuthCard
      title="Create your account"
      description="Build and share AR experiences in minutes."
      footer={
        <>
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
        <FormError error={signup.error} />
        <FormField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
          value={email}
          error={fields.email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <FormField
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          error={fields.password}
          description="At least 8 characters."
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" size="lg" className="w-full" disabled={signup.isPending}>
          {signup.isPending && <Spinner />}
          Create account
        </Button>
      </form>
    </AuthCard>
  );
}
