import { CircleAlert, CircleCheck } from "lucide-react";
import type { ReactNode } from "react";
import { ApiError, errorMessage } from "@/api/client";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Field-level messages from a validation error, keyed by field name. */
export function fieldErrors(err: unknown): Record<string, string> {
  return err instanceof ApiError && err.code === "validation" ? err.fields : {};
}

/** Shows a form-level error unless it is already shown next to a field. */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  if (
    error instanceof ApiError &&
    error.code === "validation" &&
    Object.keys(error.fields).length > 0
  ) {
    return null;
  }
  return <Notice tone="error">{errorMessage(error)}</Notice>;
}

export function Notice({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  return (
    <Alert variant={tone === "error" ? "destructive" : "default"}>
      {tone === "error" ? (
        <CircleAlert />
      ) : (
        <CircleCheck className="text-emerald-600 dark:text-emerald-400" />
      )}
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

/** The card every auth screen sits in. */
export function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
      {footer && <p className="mt-6 text-center text-sm text-muted-foreground">{footer}</p>}
    </>
  );
}

/** Only allow same-site relative redirects after login. */
export function safeNext(next: string | null): string {
  return next?.startsWith("/") && !next.startsWith("//") ? next : "/projects";
}
