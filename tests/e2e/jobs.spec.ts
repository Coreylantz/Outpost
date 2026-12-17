import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { connect, eq, jobs } from "../../packages/database/index";
import { jobsPath } from "../../packages/contracts/index";
import { randomUUID } from "node:crypto";

const narrowScreen = { width: 320, height: 720 };

test("Given a blocked import, When I save manually and reopen it, Then equivalent links keep a single posting", async ({
  page,
}) => {
  const id = randomUUID();
  // The importer rejects nonstandard HTTPS ports before DNS, so the fallback stays offline.
  const url = `https://example.invalid:8443/jobs/${id}`;
  const title = `Developer ${id}`;
  const description = "Build a keyboard-accessible workspace";
  const add = page.getByRole("button", { name: "Add job" });
  const dialog = page.getByRole("dialog");
  const link = dialog.getByRole("textbox", { name: "Job URL" });
  const save = dialog.getByRole("button", { name: "Save job" });
  try {
    await page.goto("/");
    await add.press("Enter");
    await expect(link).toBeFocused();
    await link.fill(url);
    await save.press("Enter");
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("textbox", { name: "Company" }).fill("Example Studio");
    await dialog.getByRole("textbox", { name: "Description" }).fill(description);
    await save.press("Enter");
    const saved = page.getByRole("button", { name: title });
    await expect(saved).toBeVisible();
    await page.reload();
    await saved.press("Enter");
    await expect(dialog).toContainText("Example Studio");
    await expect(dialog).toContainText(description);
    await expect(dialog.getByRole("link")).toHaveAttribute("href", url);
    await page.keyboard.press("Escape");
    await expect(saved).toBeFocused();
    await add.press("Enter");
    await link.fill(url + "?utm_source=mail");
    await save.press("Enter");
    await expect(page.getByText("Job already saved.")).toBeVisible();
    await expect(saved).toBeVisible();
  } finally {
    const db = connect(process.env.TEST_DATABASE_URL);
    await db
      .delete(jobs)
      .where(eq(jobs.url, url))
      .finally(() => db.$client.end());
  }
});

test("Given a narrow screen, When I open the save dialog, Then it reflows and passes automated accessibility checks", async ({
  page,
}) => {
  await page.setViewportSize(narrowScreen);
  await page.goto("/");
  const axe = new AxeBuilder({ page });
  await expect(page.getByRole("heading", { name: "Saved jobs" })).toBeVisible();
  expect((await axe.analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Dark mode" }).click();
  expect((await axe.analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Add job" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const contentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(contentWidth).toBeLessThanOrEqual(narrowScreen.width);
  expect((await axe.analyze()).violations).toEqual([]);
});

test("Given an installed shell, When I reload offline, Then I can retry without exposing cached jobs", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  expect(await page.evaluate(async (path) => Boolean(await caches.match(path)), jobsPath)).toBe(
    false,
  );
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/offline/i).first()).toBeVisible();
  const retry = page.getByRole("button", { name: "Retry" });
  await retry.click();
  await expect(retry).toBeVisible();
  await context.setOffline(false);
  await expect(retry).toBeHidden();
  await expect(page.getByRole("button", { name: "Add job" })).toBeEnabled();
});

test("Given the installable app, When Chromium loads the manifest, Then standalone launch and both icon sizes are available", async ({
  page,
}) => {
  await page.goto("/");
  const manifest = await page
    .locator('link[rel="manifest"]')
    .evaluate(async (link: HTMLLinkElement) => {
      const response = await fetch(link.href);
      const { display, start_url, icons } = await response.json();
      const sizes = await Promise.all(
        icons.map(async ({ src }: { src: string }) => {
          const image = new Image();
          image.src = new URL(src, response.url).href;
          await image.decode();
          return `${image.naturalWidth}x${image.naturalHeight}`;
        }),
      );
      return { display, start_url, sizes };
    });
  expect(manifest).toMatchObject({
    display: "standalone",
    start_url: "/",
    sizes: expect.arrayContaining(["192x192", "512x512"]),
  });
});
