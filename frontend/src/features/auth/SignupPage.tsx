import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useSignup } from "../../api/auth";
import { Button, TextField } from "../../components/ui";
import { FormError, fieldErrors } from "./shared";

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
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <div>
        <h1 className="text-xl font-semibold">Create your account</h1>
        <p className="mt-1 text-sm text-zinc-500">Build and share AR experiences in minutes.</p>
      </div>
      <FormError error={signup.error} />
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        required
        value={email}
        error={fields.email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <TextField
        label="Password"
        type="password"
        autoComplete="new-password"
        required
        minLength={8}
        value={password}
        error={fields.password}
        hint="At least 8 characters."
        onChange={(e) => setPassword(e.target.value)}
      />
      <Button type="submit" className="w-full" loading={signup.isPending}>
        Create account
      </Button>
      <p className="text-center text-sm text-zinc-500">
        Already have an account?{" "}
        <Link to="/login" className="font-medium text-brand-700 hover:underline">
          Log in
        </Link>
      </p>
    </form>
  );
}
