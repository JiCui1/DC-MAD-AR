import { defineConfig } from "@playwright/test";

// End-to-end tests run against the real production binary (run `make build` first;
// `make e2e` does both). Each run uses a fresh database under e2e/.data.
const PORT = 8099;

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  outputDir: "e2e/.results",
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1360, height: 860 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    launchOptions: {
      // A fake camera lets the AR viewer start; SwiftShader gives headless WebGL.
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ],
    },
  },
  webServer: {
    // The server log doubles as the "inbox": the dev mailer prints email links there.
    command: `rm -rf e2e/.data && mkdir -p e2e/.data && exec ../bin/reflect > e2e/.data/server.log 2>&1`,
    url: `http://localhost:${PORT}/api/healthz`,
    reuseExistingServer: false,
    env: {
      REFLECT_ADDR: `127.0.0.1:${PORT}`,
      REFLECT_BASE_URL: `http://localhost:${PORT}`,
      REFLECT_DB_DSN: "e2e/.data/reflect.db",
      REFLECT_STORAGE_DIR: "e2e/.data/blobs",
      REFLECT_SMTP_HOST: "",
    },
  },
});
