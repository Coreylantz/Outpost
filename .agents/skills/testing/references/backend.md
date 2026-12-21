# Backend examples

Test the public contract with the repository's fixture and request helpers.
Use independent data for cases that change state. The helper names below are
illustrative.

## Standalone case with one response outcome

```ts
it("returns the saved preference when I request an employer profile", async () => {
  const employer = await createEmployer({ preference: "interested" });

  const response = await getEmployerProfile(employer.id);

  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    id: employer.id,
    preference: "interested",
  });
});
```

The status and response fields together establish the outcome.

## Complex scenario with an initial state and a state change

```ts
describe("given an interested employer belongs to a blocked industry", () => {
  async function createScenario() {
    const industry = await createIndustry({ preference: "blocked" });
    const employer = await createEmployer({
      preference: "interested",
      industryId: industry.id,
    });

    return { employer, industry };
  }

  it("then the profile explains the block alongside the saved preference", async () => {
    const { employer, industry } = await createScenario();

    const response = await getEmployerProfile(employer.id);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      preference: "interested",
      effective: { preference: "blocked", cause: industry.name },
    });
  });

  describe("when I clear the industry block", () => {
    it("then the employer’s saved preference takes effect", async () => {
      const { employer, industry } = await createScenario();

      const update = await updateIndustryPreference(industry.id, "neutral");
      expect(update.ok).toBe(true);
      const response = await getEmployerProfile(employer.id);

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        preference: "interested",
        effective: { preference: "interested", cause: null },
      });
    });
  });
});
```

The initial response has its own test. The change case checks the result
through the same read endpoint. Both cases create the state they depend on.
