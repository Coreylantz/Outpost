# Frontend examples

Test the component or route through the controls a user can operate. When the
feature documents keyboard or focus behaviour, exercise that interaction and
assert the result. Keep the project's axe and manual accessibility checks.

These examples use Vitest and React Testing Library. The component names are illustrative.

## Simple scenario with two outcomes

```tsx
describe("when I select email notifications with Space", () => {
  const onChange = vi.fn();

  beforeEach(async () => {
    onChange.mockClear();
    const user = userEvent.setup();
    render(<NotificationSettings onChange={onChange} />);

    await user.tab();
    await user.keyboard("[Space]");
  });

  it("then email notifications are selected", () => {
    expect(screen.getByRole("checkbox", { name: "Email notifications" })).toBeChecked();
  });

  it("then the change handler receives the selected state", () => {
    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
  });
});
```

This fixture puts the checkbox first in the tab order. Each outcome gets its
own render and interaction, so each can fail independently.

## Complex scenario with initial focus and keyboard dismissal

```tsx
describe("given I opened the employer filters dialog", () => {
  async function openFilters() {
    const user = userEvent.setup();
    render(<EmployerFilters />);

    const trigger = screen.getByRole("button", { name: "Filter employers" });
    await user.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "Filter employers" });
    return { user, trigger, dialog };
  }

  it("then focus moves to the first filter", async () => {
    const { dialog } = await openFilters();

    expect(within(dialog).getByRole("combobox", { name: "Industry" })).toHaveFocus();
  });

  describe("when I press Escape", () => {
    it("then the dialog closes and focus returns to its trigger", async () => {
      const { user, trigger } = await openFilters();

      await user.keyboard("{Escape}");

      expect(
        screen.queryByRole("dialog", { name: "Filter employers" }),
      ).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
    });
  });
});
```

The first test covers focus on opening. Closing and focus return describe
one dismissal outcome. Each case opens the dialog once.

## Playwright journeys

Use the same naming patterns for critical journeys. Keep steps and assertions
in one journey when they establish one outcome. For example, save a posting,
reload, and verify the saved details in one test. Give a different journey its
own setup so it can run independently.
