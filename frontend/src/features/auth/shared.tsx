import { ApiError, errorMessage } from "../../api/client";
import { Alert } from "../../components/ui";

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
  )
    return null;
  return <Alert>{errorMessage(error)}</Alert>;
}

/** Only allow same-site relative redirects after login. */
export function safeNext(next: string | null): string {
  return next?.startsWith("/") && !next.startsWith("//") ? next : "/projects";
}
