import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { job, jobsPath } from "../../packages/contracts/index";
import { connect, employers, eq, jobs } from "../../packages/database/index";

test.use({ serviceWorkers: "block" });
const wide = { width: 1280, height: 600 };
const phone = { width: 320, height: 720 };
const top = 0;

test.describe("Given JavaScript is disabled", () => {
  test.use({ javaScriptEnabled: false });

  test("Then the browser title is Outpost", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("Outpost");
  });
});

test("Given a scrolled profile, When I open the tracker, filter it, choose Board, go back, forward and reload, Then each page keeps its place", async ({
  page,
  request,
}) => {
  const title = "Routing Engineer " + randomUUID();
  const created = await request.post(jobsPath, {
    data: {
      url: "https://example.invalid/jobs/" + randomUUID(),
      title,
      company: "Routing Studio " + randomUUID(),
      description: "Build pages that change without reloading",
    },
  });
  const saved = job.parse(await created.json());
  const scrollY = () => page.evaluate(() => window.scrollY);
  const searchBox = page.getByRole("searchbox", { name: "Search jobs" });
  const board = page.getByRole("button", { name: "Board" });
  try {
    await page.setViewportSize(wide);
    await page.goto("/profile");
    // Scroll only once the whole form is in, so later content cannot move the page.
    await expect(page.getByRole("button", { name: "Save profile" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Exclude" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(top, document.body.scrollHeight));
    await expect.poll(scrollY).toBeGreaterThan(top);
    const profilePlace = await scrollY();

    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Job tracker" })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Job tracker" })).toBeFocused();
    await expect(page).toHaveTitle("Job tracker · Outpost");
    expect(await scrollY()).toBe(top);
    await searchBox.pressSequentially(title);
    await board.click();

    await page.goBack();
    await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeFocused();
    await expect.poll(scrollY).toBe(profilePlace);

    await page.goForward();
    await expect(searchBox).toHaveValue(title);
    await expect(board).toHaveAttribute("aria-pressed", "true");

    await page.reload();
    await expect(searchBox).toHaveValue(title);
    await expect(board).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: title })).toBeVisible();
  } finally {
    const db = connect(process.env.TEST_DATABASE_URL);
    await db.delete(jobs).where(eq(jobs.id, saved.id));
    if (saved.employerId) await db.delete(employers).where(eq(employers.id, saved.employerId));
    await db.$client.end();
  }
});

test("Given a phone, When I choose a page from the menu, Then the menu closes and focus starts at its heading", async ({
  page,
}) => {
  await page.setViewportSize(phone);
  await page.goto("/");
  const menu = page.getByRole("navigation", { name: "Main" });
  await page.getByRole("button", { name: "Menu" }).click();
  await menu.getByRole("link", { name: "Settings" }).click();
  await expect(menu).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeFocused();
});
