import { randomUUID } from "node:crypto";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { employerPage, job, jobsPath } from "../../packages/contracts/index";
import { connect, employers, eq, jobs } from "../../packages/database/index";

test.use({ serviceWorkers: "block", viewport: { width: 320, height: 720 } });

test("Given a tracked employer, When I exclude it with the keyboard and reload, Then the exclusion remains until I undo it", async ({
  page,
  request,
}) => {
  const company = "Keyboard Studio " + randomUUID();
  const created = await request.post(jobsPath, {
    data: {
      url: "https://example.invalid/jobs/" + randomUUID(),
      title: "Frontend Engineer",
      company,
      description: "Build accessible tools",
    },
  });
  const saved = job.parse(await created.json());
  const db = connect(process.env.TEST_DATABASE_URL);
  try {
    expect(saved.employerId).toBeTruthy();
    await page.goto("/tracker");
    await page.getByRole("link", { name: company }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: company })).toBeVisible();
    await expect(page.getByText("Frontend Engineer")).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    const neutral = page.getByRole("radio", { name: "No preference" });
    await neutral.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(page.getByText("Excluded · your choice")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("radio", { name: "Excluded" })).toBeChecked();

    await page.getByRole("radio", { name: "Excluded" }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(neutral).toBeChecked();
    await expect(page.getByText("Excluded · your choice")).toBeHidden();
    await expect(page).toHaveURL(employerPage + saved.employerId);
  } finally {
    await db.delete(jobs).where(eq(jobs.id, saved.id));
    if (saved.employerId) await db.delete(employers).where(eq(employers.id, saved.employerId));
    await db.$client.end();
  }
});
