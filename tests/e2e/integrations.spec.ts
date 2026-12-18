import { randomUUID } from "node:crypto";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  discoveryPath,
  integrations,
  integrationsPath,
  job,
  jobsPath,
} from "../../packages/contracts/index";
import { connect, eq, jobs } from "../../packages/database/index";

// Keep the provider stub in control of every discovery request.
test.use({ serviceWorkers: "block", viewport: { width: 320, height: 720 } });

const provider = "FreeHire";

test("Given a disabled provider, When I enable it and reload, Then I can review a result before saving it", async ({
  page,
  request,
}) => {
  const settingsResponse = await request.get(integrationsPath);
  const initial = integrations.parse(await settingsResponse.json());
  async function configure(enabled: boolean) {
    await expect(
      await request.patch(integrationsPath, { data: { name: provider, enabled } }),
    ).toBeOK();
  }
  const query = "Frontend in Toronto";
  const url = "https://example.invalid/jobs/" + randomUUID();
  const posting = {
    title: "Senior Frontend Engineer",
    company: "Example Studio",
    description: "Build accessible forms",
    url,
    source: provider,
  };
  await page.route("**" + discoveryPath, (route) => route.fulfill({ json: [posting] }));
  const settings = page.getByRole("link", { name: "Settings" });
  const toggle = page.getByRole("switch", { name: provider });
  const dialog = page.getByRole("dialog");
  const axe = new AxeBuilder({ page });
  try {
    await configure(false);
    await page.goto("/");
    const menu = page.getByRole("button", { name: "Menu" });
    await expect(settings).toBeHidden();
    await menu.press("Enter");
    await expect(settings).toBeVisible();
    const trigger = await menu.boundingBox();
    const navigation = await page.getByRole("navigation").boundingBox();
    expect(navigation!.y).toBeGreaterThanOrEqual(trigger!.y + trigger!.height);
    expect((await axe.analyze()).violations).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
    await expect(settings).toBeHidden();
    await menu.click();
    await settings.click();
    await expect(toggle).toBeEnabled();
    await expect(toggle).not.toBeChecked();
    expect((await axe.analyze()).violations).toEqual([]);
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith(integrationsPath) && response.request().method() === "PATCH",
    );
    await toggle.press("Space");
    expect((await saved).ok()).toBe(true);
    await expect(toggle).toBeChecked();
    await expect(page).toHaveURL(/\/settings$/);
    await page.reload();
    await expect(toggle).toBeChecked();
    await page.getByRole("link", { name: "Job Hunter home" }).click();
    await page.getByRole("button", { name: "Dark mode" }).click();
    await page.getByRole("button", { name: "Discover", exact: true }).click();
    await expect(dialog.getByRole("combobox")).not.toBeAttached();
    await dialog.getByLabel("Keywords").fill(query);
    const search = page.waitForRequest("**" + discoveryPath);
    await dialog.getByRole("button", { name: "Search", exact: true }).click();
    expect((await search).postDataJSON()).toEqual({ query });
    await dialog.getByText(posting.title, { exact: true }).click();
    await expect(dialog).toContainText(posting.description);
    expect((await axe.analyze()).violations).toEqual([]);
    async function stored() {
      const response = await request.get(jobsPath);
      return job
        .array()
        .parse(await response.json())
        .find((item) => item.title === posting.title && item.company === posting.company);
    }
    expect(await stored()).toBeUndefined();
    await dialog.getByRole("button", { name: "Save job" }).click();
    await expect.poll(stored).toMatchObject({ ...posting, url: expect.stringMatching(/\/open$/) });
  } finally {
    await configure(initial.FreeHire);
    const db = connect(process.env.TEST_DATABASE_URL);
    await db
      .delete(jobs)
      .where(eq(jobs.url, url))
      .finally(() => db.$client.end());
  }
});

test("Given pasted text, When I review it, Then I can edit the extracted details locally", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add job" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Paste text" }).click();
  const title = "Senior Frontend Engineer";
  const company = "Example Studio";
  const description = "Build accessible forms for public libraries.";
  await dialog.getByLabel("Posting text").fill([title, company, description].join("\n"));
  await dialog.getByRole("button", { name: "Review details" }).click();
  await expect(dialog.getByLabel("Title")).toHaveValue(title);
  await expect(dialog.getByLabel("Company")).toHaveValue(company);
  await expect(dialog.getByLabel("Description")).toHaveValue(description);
  await dialog.getByLabel("Title").fill("Updated role");
});
