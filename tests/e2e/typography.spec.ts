import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { employerPage, job, jobsPath } from "../../packages/contracts/index";
import { connect, employers, eq, jobs } from "../../packages/database/index";

const textSizes = ["--text-m", "--text-l", "--text-xl"];
// Lists every element with its own text whose size is not one of the text variables, hidden ones included.
function offSizes(page: Page) {
  return page.evaluate((variables) => {
    const allowed = new Set(
      variables.map((name) => {
        const probe = document.createElement("span");
        probe.style.fontSize = `var(${name})`;
        document.body.append(probe);
        const size = getComputedStyle(probe).fontSize;
        probe.remove();
        return size;
      }),
    );
    return [...document.body.querySelectorAll("*")]
      .filter((element) =>
        [...element.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
        ),
      )
      .map((element) => ({ element, size: getComputedStyle(element).fontSize }))
      .filter(({ size }) => !allowed.has(size))
      .map(({ element, size }) => `${element.localName}.${element.className} ${size}`);
  }, textSizes);
}

test("Given every page, When text renders, Then each size comes from a text variable", async ({
  page,
  request,
}) => {
  const created = await request.post(jobsPath, {
    data: {
      url: "https://example.invalid/jobs/" + randomUUID(),
      title: "Type Scale Engineer " + randomUUID(),
      company: "Type Studio " + randomUUID(),
      description: "Check every size",
    },
  });
  const saved = job.parse(await created.json());
  const db = connect(process.env.TEST_DATABASE_URL);
  try {
    for (const path of ["/", "/search", "/tracker", "/profile", "/settings"]) {
      await page.goto(path);
      await expect(page.getByRole("status").filter({ hasText: "Loading" })).toBeHidden();
      expect(await offSizes(page), path).toEqual([]);
    }
    await page.goto("/tracker");
    await page.getByRole("button", { name: saved.title }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await offSizes(page), "job dialog").toEqual([]);
    await page.goto(employerPage + saved.employerId);
    await expect(page.getByRole("heading", { level: 1, name: saved.company })).toBeVisible();
    expect(await offSizes(page), "employer page").toEqual([]);
  } finally {
    await db.delete(jobs).where(eq(jobs.id, saved.id));
    if (saved.employerId) await db.delete(employers).where(eq(employers.id, saved.employerId));
    await db.$client.end();
  }
});
