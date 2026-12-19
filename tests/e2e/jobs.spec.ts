import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { connect, eq, jobs } from "../../packages/database/index";
import { jobsPath } from "../../packages/contracts/index";
import { randomUUID } from "node:crypto";

async function removeJob(url: string) {
  const db = connect(process.env.TEST_DATABASE_URL);
  await db
    .delete(jobs)
    .where(eq(jobs.url, url))
    .finally(() => db.$client.end());
}

const narrowScreen = { width: 320, height: 720 };
const wide = { width: 1280, height: 800 };
// Layout positions may land on subpixels, so compare them to the nearest pixel.
const wholePixels = 0;
const leftEdge = 0;
const noSidewaysScroll = 0;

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
    await page.goto("/tracker");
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
    const guarded = dialog.getByRole("link");
    await expect(guarded).toHaveAttribute("href", /^\/api\/jobs\/[^/]+\/open$/);
    const destination = await page.request.get((await guarded.getAttribute("href"))!);
    expect(destination.ok()).toBe(false);
    expect(await destination.text()).toContain("could not be verified");
    await page.keyboard.press("Escape");
    await expect(saved).toBeFocused();
    await add.press("Enter");
    await link.fill(url + "?utm_source=mail");
    await save.press("Enter");
    await expect(page.getByText("Job already saved.")).toBeVisible();
    await expect(saved).toBeVisible();
  } finally {
    await removeJob(url);
  }
});

test("Given a narrow screen, When I open the save dialog, Then it reflows and passes automated accessibility checks", async ({
  page,
}) => {
  await page.setViewportSize(narrowScreen);
  await page.goto("/tracker");
  const axe = new AxeBuilder({ page });
  await expect(page.getByRole("heading", { name: "Job tracker" })).toBeVisible();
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
  await page.goto("/tracker");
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

const tracking = test.extend<{ title: string }>({
  title: async ({ request }, use) => {
    const id = randomUUID();
    const title = `Engineer ${id}`;
    const url = `https://example.invalid/jobs/${id}`;
    const response = await request.post(jobsPath, {
      data: { title, url, company: "Vanilla Studio", description: "Build accessible dashboards" },
    });
    await expect(response).toBeOK();
    try {
      await use(title);
    } finally {
      await removeJob(url);
    }
  },
});

tracking(
  "Given a job, When I record an application, Then its follow-up opens the saved notes and history after reload",
  async ({ page, title }) => {
    await page.goto("/tracker");
    await page.getByRole("button", { name: title, exact: true }).click();
    const dialog = page.getByRole("dialog");
    const resume = "Design systems v2";
    const notes = "Send a portfolio update";
    const dueDate = "2020-01-01";
    await dialog
      .getByRole("combobox", { name: "Stage", exact: true })
      .selectOption({ label: "Applied" });
    await dialog.getByLabel("Resume version").fill(resume);
    await dialog.getByLabel("Notes").fill(notes);
    await dialog.getByLabel("Follow-up date").fill(dueDate);
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();
    await page.reload();
    await page
      .getByRole("region", { name: "Due follow-ups" })
      .getByRole("button", { name: title })
      .click();
    await expect(dialog.getByLabel("Notes")).toHaveValue(notes);
    await expect(dialog.getByLabel("Follow-up date")).toHaveValue(dueDate);
    await expect(dialog.getByLabel("Resume version")).toHaveValue(resume);
    await expect(dialog.getByText(resume, { exact: false })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  },
);

tracking(
  "Given a selected job, When I move and undo by keyboard, Then both views retain the filter and selection",
  async ({ page, title }) => {
    await page.goto("/tracker");
    const search = page.getByLabel("Search jobs");
    const button = page.getByRole("button", { name: title, exact: true });
    await search.fill(title);
    await button.press("Enter");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Board", exact: true }).click();
    await expect(button).toHaveAttribute("aria-current", "true");
    const move = page.getByLabel(`Move ${title}`);
    await move.press("a");
    const applied = page.getByRole("region", { name: "Applied", exact: true });
    await expect(applied.getByRole("button", { name: title })).toBeFocused();
    await expect(page.getByRole("status").filter({ hasText: "Applied" })).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).press("Enter");
    await expect(
      page.getByRole("region", { name: "Saved", exact: true }).getByRole("button", { name: title }),
    ).toBeFocused();
    const axe = new AxeBuilder({ page });
    expect((await axe.analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Dark mode" }).click();
    expect((await axe.analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "List", exact: true }).click();
    await expect(search).toHaveValue(title);
    await expect(button).toHaveAttribute("aria-current", "true");
    await expect(move).toHaveValue("Saved");
  },
);

tracking(
  "Given a card, When I drag it to Applied and fit the board, Then it stays in its new lane after reset",
  async ({ page, title }) => {
    await page.goto("/tracker");
    await page.getByRole("button", { name: "Board", exact: true }).click();
    const board = page.getByRole("region", { name: "Application board" });
    const applied = board.getByRole("region", { name: "Applied", exact: true });
    await board.getByRole("article").filter({ hasText: title }).dragTo(applied);
    await expect(applied.getByRole("button", { name: title })).toBeFocused();
    const controls = page.getByRole("group", { name: "Board controls" });
    const scrollLeft = () => board.evaluate((element) => element.scrollLeft);
    const initialOffset = await scrollLeft();
    await controls.getByRole("button", { name: "Pan right" }).click();
    await expect.poll(scrollLeft).toBeGreaterThan(initialOffset);
    await controls.getByRole("button", { name: "Fit" }).click();
    await expect(board.getByRole("region", { name: "Withdrawn" })).toBeInViewport();
    await controls.getByRole("button", { name: "Reset" }).click();
    await expect(applied.getByRole("button", { name: title })).toBeInViewport();
  },
);

test("Given a wide screen, When I open a page, Then a full-height sidebar lists every section without a menu button", async ({
  page,
}) => {
  await page.setViewportSize(wide);
  await page.goto("/search");
  const sidebar = page.getByRole("navigation", { name: "Main" });
  await expect(sidebar).toBeVisible();
  await expect(page.getByRole("button", { name: "Menu" })).toBeHidden();
  await expect(sidebar.getByRole("link", { name: "Search" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const nav = (await sidebar.boundingBox())!;
  const header = (await page.getByRole("banner").boundingBox())!;
  const main = (await page.getByRole("main").boundingBox())!;
  expect(nav.x).toBe(leftEdge);
  expect(nav.y).toBeCloseTo(header.y + header.height, wholePixels);
  expect(nav.y + nav.height).toBeCloseTo(wide.height, wholePixels);
  expect(nav.x + nav.width).toBeLessThanOrEqual(main.x);
  await page.mouse.wheel(noSidewaysScroll, wide.height);
  await expect.poll(async () => (await sidebar.boundingBox())!.y).toBeCloseTo(nav.y, wholePixels);
  await sidebar.getByRole("link", { name: "Profile" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("Given a wider browser, When text renders, Then it grows from its base size while spacing stays put", async ({
  page,
}) => {
  const baseText = 16;
  const ratio = 1.618;
  const widest = { width: 1920, height: 1080 };
  async function measure(size: { width: number; height: number }) {
    await page.setViewportSize(size);
    await page.goto("/");
    await page.getByRole("heading", { level: 1 }).waitFor();
    return page.evaluate(() => {
      const px = (element: Element, property: string) =>
        parseFloat(getComputedStyle(element).getPropertyValue(property));
      return {
        body: px(document.body, "font-size"),
        heading: px(document.querySelector("h1")!, "font-size"),
        space: px(document.querySelector("main")!, "padding-inline-start"),
      };
    });
  }
  const phone = await measure(narrowScreen);
  const desk = await measure(wide);
  const large = await measure(widest);
  expect(phone.body).toBe(baseText);
  expect(desk.body).toBe(baseText);
  expect(large.body).toBeGreaterThan(baseText);
  expect(large.heading / large.body).toBeCloseTo(ratio * ratio, wholePixels);
  expect(large.space).toBe(desk.space);
});

test("Given a phone, When I open the menu, Then the sections appear below the menu button", async ({
  page,
}) => {
  await page.setViewportSize(narrowScreen);
  await page.goto("/");
  const sidebar = page.getByRole("navigation", { name: "Main" });
  await expect(sidebar).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(sidebar.getByRole("link", { name: "Job tracker" })).toBeVisible();
});

// Block the app bundle so only what the page paints before React starts is checked.
const darkBackground = "rgb(21, 21, 50)";
for (const { given, setup } of [
  {
    given: "a saved dark theme",
    setup: (page: Page) => page.addInitScript(() => localStorage.setItem("theme", "dark")),
  },
  {
    given: "a dark system theme",
    setup: (page: Page) => page.emulateMedia({ colorScheme: "dark" }),
  },
]) {
  test(`Given ${given}, When a page loads before its script, Then the background is already dark`, async ({
    page,
  }) => {
    await setup(page);
    await page.route("**/assets/*.js", (route) => route.abort());
    await page.goto("/search");
    const background = await page.evaluate(
      () => getComputedStyle(document.documentElement).backgroundColor,
    );
    expect(background).toBe(darkBackground);
  });
}

test("Given no theme preference, When the system changes, Then the app follows it until I choose a theme", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const mode = page.getByRole("button", { name: "Dark mode" });
  await expect(mode).toHaveAttribute("aria-pressed", "true");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(mode).toHaveAttribute("aria-pressed", "false");
  await mode.click();
  await page.reload();
  await expect(mode).toHaveAttribute("aria-pressed", "true");
});

for (const path of ["/", "/search", "/tracker", "/profile", "/settings"]) {
  test(`Given ${path}, When I activate the first keyboard link, Then a visible link skips focus to accessible main content`, async ({
    page,
  }) => {
    await page.goto(path);
    await page.getByRole("main").waitFor();
    await expect(page.getByRole("status").filter({ hasText: "Loading" })).toBeHidden();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to main content" });
    await expect(skip).toBeFocused();
    // Visible is not enough: nothing, such as the sticky top bar, may cover the link.
    const onTop = () =>
      skip.evaluate((link) => {
        const box = link.getBoundingClientRect();
        const middle = 2;
        return (
          document.elementFromPoint(box.x + box.width / middle, box.y + box.height / middle) ===
          link
        );
      });
    await expect.poll(onTop).toBe(true);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();
  });
}
