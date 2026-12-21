import { randomUUID } from "node:crypto";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  importsPath,
  integrations,
  integrationsPath,
  job,
  jobsPath,
  preferences,
  preferencesPath,
} from "../../packages/contracts/index";
import { connect, eq, jobs, opportunities, profiles } from "../../packages/database/index";

test.use({ serviceWorkers: "block", viewport: { width: 320, height: 720 } });

const provider = "FreeHire";

test("Given a disabled provider, When I enable it and save a new match, Then the match joins my tracker", async ({
  page,
  request,
}) => {
  const initial = integrations.parse(await (await request.get(integrationsPath)).json());
  const savedProfile = preferences
    .nullable()
    .parse(await (await request.get(preferencesPath)).json());
  async function configure(enabled: boolean) {
    await expect(
      await request.patch(integrationsPath, { data: { name: provider, enabled } }),
    ).toBeOK();
  }
  const posting = {
    title: "Senior Frontend Engineer " + randomUUID(),
    company: "Example Studio",
    description: "Build accessible forms",
  };
  const settings = page.getByRole("link", { name: "Settings" });
  const toggle = page.getByRole("switch", { name: provider });
  const axe = new AxeBuilder({ page });
  let imported: string | undefined;
  try {
    await configure(false);
    await expect(
      await request.put(preferencesPath, { data: { roles: ["Frontend engineer"] } }),
    ).toBeOK();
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

    const created = await request.post(importsPath, { data: posting });
    await expect(created).toBeOK();
    imported = (await created.json()).id;
    await page.getByRole("link", { name: "Job Hunter home" }).click();
    await page.getByRole("link", { name: "Review new matches" }).click();
    const found = page.getByRole("article", { name: posting.title });
    await expect(found).toContainText("You added this");
    await page.getByRole("button", { name: "Dark mode" }).click();
    expect((await axe.analyze()).violations).toEqual([]);
    async function stored() {
      const response = await request.get(jobsPath);
      return job
        .array()
        .parse(await response.json())
        .find((item) => item.title === posting.title);
    }
    expect(await stored()).toBeUndefined();
    await found.getByRole("button", { name: "Save to tracker" }).click();
    await expect(page.getByRole("status").filter({ hasText: "to your tracker" })).toBeVisible();
    await expect.poll(stored).toMatchObject(posting);
    await found.getByRole("link", { name: "In your tracker" }).click();
    await expect(page.getByRole("button", { name: posting.title })).toBeVisible();
  } finally {
    await configure(initial.FreeHire.enabled);
    const db = connect(process.env.TEST_DATABASE_URL);
    try {
      if (savedProfile) await request.put(preferencesPath, { data: savedProfile });
      else await db.delete(profiles);
      if (imported) await db.delete(opportunities).where(eq(opportunities.id, imported));
      await db.delete(jobs).where(eq(jobs.title, posting.title));
    } finally {
      await db.$client.end();
    }
  }
});

test("Given pasted text, When I review it, Then I can edit the extracted details locally", async ({
  page,
}) => {
  await page.goto("/tracker");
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
