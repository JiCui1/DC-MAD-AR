import { createBrowserRouter } from "react-router";
import { ForgotPasswordPage } from "../features/auth/ForgotPasswordPage";
import { LoginPage } from "../features/auth/LoginPage";
import { ResetPasswordPage } from "../features/auth/ResetPasswordPage";
import { SignupPage } from "../features/auth/SignupPage";
import { VerifyEmailPage } from "../features/auth/VerifyEmailPage";
import { LandingPage } from "../features/landing/LandingPage";
import { MarkersPage } from "../features/projects/MarkersPage";
import { ProjectsPage } from "../features/projects/ProjectsPage";
import { AppLayout, AuthLayout, RequireAuth, RequireGuest, RouteError } from "./layout";

// Route map. To add a page: create it under src/features/<feature>/ and add it here.
export const router = createBrowserRouter([
  {
    errorElement: <RouteError />,
    children: [
      { path: "/", element: <LandingPage /> },
      { path: "/verify-email", element: <VerifyEmailPage /> },
      { path: "/markers", element: <MarkersPage /> },
      {
        element: <RequireGuest />,
        children: [
          {
            element: <AuthLayout />,
            children: [
              { path: "/login", element: <LoginPage /> },
              { path: "/signup", element: <SignupPage /> },
              { path: "/forgot-password", element: <ForgotPasswordPage /> },
              { path: "/reset-password", element: <ResetPasswordPage /> },
            ],
          },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            path: "/projects/:id",
            // The editor pulls in three.js; load it only when needed.
            lazy: async () => ({
              Component: (await import("../features/editor/EditorPage")).EditorPage,
            }),
          },
          {
            element: <AppLayout />,
            children: [{ path: "/projects", element: <ProjectsPage /> }],
          },
        ],
      },
      { path: "*", element: <RouteError notFound /> },
    ],
  },
]);
