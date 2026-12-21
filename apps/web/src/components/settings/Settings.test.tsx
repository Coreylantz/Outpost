// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { integrationsPath } from "@job-hunter/contracts";
import { renderApp } from "../../test/renderApp";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const settings = {
  Direct: { enabled: true, setupComplete: true },
  FreeHire: { enabled: false, setupComplete: true },
  JSearch: { enabled: false, setupComplete: false },
};
it("Given disabled providers, When I enable FreeHire, Then the server confirms the setting and JSearch remains unavailable", async () => {
  const { user, fetcher } = await renderApp("/settings", {
    ["GET " + integrationsPath]: settings,
    ["PATCH " + integrationsPath]: {
      ...settings,
      FreeHire: { ...settings.FreeHire, enabled: true },
    },
  });
  expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Job Hunter home" })).toHaveAttribute("href", "/");
  expect(screen.getByRole("button", { name: "Menu" })).toBeVisible();
  await user.click(await screen.findByRole("switch", { name: "FreeHire" }));
  expect(await screen.findByRole("switch", { name: "FreeHire", checked: true })).toBeTruthy();
  expect(fetcher).toHaveBeenLastCalledWith(
    integrationsPath,
    expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({ name: "FreeHire", enabled: true }),
    }),
  );
  expect(screen.getByRole("switch", { name: "JSearch" })).toBeDisabled();
  expect(screen.getByRole("switch", { name: "JSearch" })).toHaveAccessibleDescription(
    "Unavailable under the free-only discovery policy.",
  );
});
