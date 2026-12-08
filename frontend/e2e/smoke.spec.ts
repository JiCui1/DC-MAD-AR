// The core user journey, end to end in a real browser against the real binary:
// request magic link → sign in → create project → upload → place → edit → save →
// publish → open the AR viewer → log out.
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

/** Reads the most recent sign-in link from the server log (dev mailer). */
function lastMagicLink(): string {
  const log = readFileSync("e2e/.data/server.log", "utf8");
  const matches = [...log.matchAll(/\/login\?token=([A-Za-z0-9_%-]+)/g)];
  const last = matches.at(-1)?.[1];
  if (!last) throw new Error("no magic link in server log");
  return decodeURIComponent(last);
}

function transformInputs(page: Page) {
  return page.locator('fieldset input[type="number"]');
}

test("create, edit, publish and view a project", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // Request a magic link and use the link printed by the local mailer.
  await page.goto("/");
  await page.getByRole("link", { name: "Get started" }).click();
  await page.getByLabel("Email").fill(`e2e-${Date.now()}@example.com`);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByText(/a sign-in link is on its way/)).toBeVisible();
  await page.goto(`/login?token=${lastMagicLink()}`);
  await page.getByRole("button", { name: "Continue to Reflect AR" }).click();
  await expect(page).toHaveURL(/\/projects$/);

  // Create a project and upload a model.
  await page.getByRole("button", { name: "Create your first project" }).click();
  await expect(page).toHaveURL(/\/projects\/[a-z0-9]{20}$/);
  await page.setInputFiles('input[type="file"]', "e2e/fixtures/cube.glb");
  // The asset row (not the transient upload-progress row, which shows the same name).
  await expect(page.getByTitle("cube.glb")).toBeVisible();

  // Place it: the 2×2×2 cube is auto-fitted to the 1-unit marker.
  await page.getByRole("button", { name: "Place" }).click();
  await expect(transformInputs(page)).toHaveCount(9);
  await expect(transformInputs(page).nth(6)).toHaveValue("0.5"); // scale x
  await expect(transformInputs(page).nth(1)).toHaveValue("0.5"); // position y: standing on the marker

  // Edit and save with the keyboard shortcut.
  await transformInputs(page).nth(4).fill("45"); // rotation y
  await page.getByLabel("Project title").fill("E2E Gallery");
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByText("All changes saved")).toBeVisible();

  // Persisted?
  await page.reload();
  await expect(page.getByLabel("Project title")).toHaveValue("E2E Gallery");
  await expect(transformInputs(page).nth(4)).toHaveValue("45");

  // Publish and get the share link.
  await page.getByRole("button", { name: "Share" }).click();
  await page.getByRole("switch", { name: "Published" }).click();
  const shareUrl = await page.getByLabel("Share link").inputValue();
  expect(shareUrl).toMatch(/\/v\/[a-z0-9]{10}$/);

  // The viewer builds the AR scene and starts the (fake) camera.
  const viewer = await context.newPage();
  viewer.on("pageerror", (e) => errors.push(`viewer: ${e.message}`));
  await viewer.goto(shareUrl);
  await expect(viewer.locator("a-marker")).toHaveAttribute("url", "/markers/hiro.patt");
  await expect(viewer.getByText("Point your camera at a marker")).toBeVisible({ timeout: 30_000 });
  await viewer.goto("/v/doesnotexist");
  await expect(viewer.getByText("doesn't exist or isn't published")).toBeVisible();

  // Dashboard reflects the project; logging out protects it.
  await page.goto("/projects");
  await expect(page.getByText("E2E Gallery")).toBeVisible();
  await expect(page.getByText("Published", { exact: true })).toBeVisible();
  // The editor rendered and uploaded a preview of the placed model.
  const thumb = page.locator('img[src*="/thumbnail?v="]');
  await expect(thumb).toBeVisible();
  await expect
    .poll(() => thumb.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBe(800);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/login\?next=/);

  expect(errors).toEqual([]);
});

test("magic links are single-use and remember-me persists the session", async ({ page }) => {
  const email = `magic-${Date.now()}@example.com`;
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Remember me for 30 days").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByText(/a sign-in link is on its way/)).toBeVisible();
  const token = lastMagicLink();
  await page.goto(`/login?token=${token}&remember=1`);
  await page.getByRole("button", { name: "Continue to Reflect AR" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  const cookies = await page.context().cookies();
  expect(cookies.find((cookie) => cookie.name === "reflect_session")?.expires).toBeGreaterThan(
    Date.now() / 1000,
  );

  // Reusing the consumed link must fail and must not sign out the active session.
  await page.goto(`/login?token=${token}&remember=1`);
  await page.getByRole("button", { name: "Continue to Reflect AR" }).click();
  await expect(page.getByText(/invalid or has expired/i)).toBeVisible();
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/projects$/);
});
