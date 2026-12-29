import { Readable } from "node:stream";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { connect } from "@outpost/database";
import {
  employersPath as employers,
  industriesPath,
  exclusionsPath,
  importsPath as imports,
  integrationsPath,
  jobsPath,
  opportunitiesPath as opportunities,
  preferencesPath,
  runsPath as runs,
  type Role,
} from "@outpost/contracts";
import { createApp } from "../app";
import {
  linkEmployers,
  relinkEmployer,
  resolveEmployer,
} from "../repositories/employerIdentity.repository";

// Logos arrive through the same guarded downloader as direct imports.
const logoReply = vi.hoisted(() => ({ type: "image/webp", body: Buffer.from("RIFF") }));
vi.mock("node:https", () => ({
  get(_url: URL, _options: unknown, respond: (response: Readable) => void) {
    const success = 200;
    const response = Object.assign(Readable.from([logoReply.body]), {
      statusCode: success,
      headers: { "content-type": logoReply.type },
    });
    respond(response);
    return response;
  },
}));

const databaseUrl = process.env.TEST_DATABASE_URL;
const ok = 200,
  created = 201,
  both = 2,
  single = 1,
  invalid = 400,
  notFound = 404,
  conflict = 409,
  unavailable = 502,
  logoLimit = 100_001;
const offer = {
  title: "Senior Frontend Engineer",
  company: "Northwind",
  company_slug: "northwind",
  source: "greenhouse",
  source_type: "ats",
  external_id: "northwind:1",
  description: "Build accessible tools",
  location: "Toronto, Canada",
  category: "frontend",
  experience_level: "senior",
};
const profile = { roles: ["frontend"], schedule: "paused" };
const company = {
  slug: "northwind",
  name: "Northwind",
  tagline: "Tools for builders",
  company_info: { website: "https://www.northwind.example" },
  industries: ["software-development", "defense"],
  company_types: ["product"],
};
const logoUrl = "https://cdn.northwind.example/logo.webp";
function provider(logo: string) {
  return vi.fn(async (input: URL | string) => {
    const url = String(input);
    if (url.includes("/companies/"))
      return Response.json({ data: { company, jobs: [{ public_slug: "role-1" }] } });
    if (url.includes("/jobs/role-1"))
      return Response.json({ data: { company_slug: "northwind", company_logo: logo } });
    return new Response(null, { status: 404 });
  });
}
const description = "Build accessible tools";

describe.runIf(databaseUrl)("employers", () => {
  if (!databaseUrl || new URL(databaseUrl).pathname !== "/outpost_test")
    throw Error("test database required");
  const db = connect(databaseUrl);
  const api = request(createApp(db));
  async function search(...rows: object[]) {
    await api.put(preferencesPath).send(profile).expect(ok);
    await api.patch(integrationsPath).send({ name: "FreeHire", enabled: true }).expect(ok);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: rows })),
    );
    await api.post(runs).expect(ok);
    vi.unstubAllGlobals();
  }
  const all = async () => (await api.get(opportunities + "?all=true")).body;
  afterEach(async () => {
    vi.unstubAllGlobals();
    Object.assign(logoReply, { type: "image/webp", body: Buffer.from("RIFF") });
    await db.$client.query(
      "DELETE FROM jobs; DELETE FROM opportunities; DELETE FROM employers; DELETE FROM industries; DELETE FROM excluded_companies; DELETE FROM integrations; DELETE FROM discovery_runs; DELETE FROM discovery_preferences",
    );
  });
  afterAll(async () => {
    await db.$client.end();
  });

  it("Given a discovered employer, When I save one of its roles manually, Then both share one employer", async () => {
    await search(offer);
    await api
      .post(jobsPath)
      .send({
        url: "https://example.org/jobs/2",
        title: "Staff Engineer",
        company: "Northwind, Inc.",
        description,
      })
      .expect(created);
    const [first, second] = await all();
    expect(first.employerId).toBeTruthy();
    expect(second.employerId).toBe(first.employerId);
    const { body } = await api.get(employers + "/" + first.employerId).expect(ok);
    expect(body).toMatchObject({ name: "Northwind", industries: [] });
    expect(body.roles).toHaveLength(both);
  });

  it("Given a recruiter posting, When it is discovered, Then it stays usable without an employer", async () => {
    await search({ ...offer, via_recruiter: true });
    expect(await all()).toMatchObject([{ company: "Northwind", employerId: null }]);
  });

  it("Given an employer with a sourced domain, When a posting is hosted on that domain under another name, Then the posting URL alone does not identify the employer", async () => {
    await search(offer);
    const [{ employerId }] = await all();
    await db.$client.query("UPDATE employers SET domain='northwind.example' WHERE id=$1", [
      employerId,
    ]);
    const careers = await api
      .post(imports)
      .send({
        url: "https://careers.northwind.example/jobs/9",
        title: "Designer",
        company: "NW Labs",
        description,
      })
      .expect(ok);
    expect(careers.body.employerId).toBeTruthy();
    expect(careers.body.employerId).not.toBe(employerId);
  });

  it("Given roles saved before employers existed, When the API starts, Then they are linked and keep their names", async () => {
    await api.post(imports).send({ text: "Engineer\nNorthwind Ltd\nBuild tools" }).expect(ok);
    await db.$client.query("UPDATE opportunities SET employer_id=NULL; DELETE FROM employers");
    await linkEmployers(db);
    const [row] = await all();
    expect(row).toMatchObject({ company: "Northwind Ltd" });
    expect((await api.get(employers + "/" + row.employerId).expect(ok)).body.name).toBe(
      "Northwind Ltd",
    );
  });

  async function discovered() {
    await search(offer);
    const [{ employerId }] = await all();
    return employers + "/" + employerId;
  }

  it("Given FreeHire is off, When I refresh an employer, Then no provider is contacted", async () => {
    const path = await discovered();
    await api.patch(integrationsPath).send({ name: "FreeHire", enabled: false }).expect(ok);
    const fetcher = provider(logoUrl);
    vi.stubGlobal("fetch", fetcher);
    await api
      .post(path + "/refresh")
      .send({})
      .expect(conflict);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("Given a discovered employer, When I refresh it, Then sourced values and a cached logo appear without contacting the provider again", async () => {
    const path = await discovered();
    vi.stubGlobal("fetch", provider(logoUrl));
    const { body } = await api
      .post(path + "/refresh")
      .send({})
      .expect(ok);
    const source = "https://freehire.me/api/v1/companies/northwind?limit=1";
    expect(body).toMatchObject({
      domain: "northwind.example",
      hasLogo: true,
      profile: {
        website: { value: "https://www.northwind.example", source },
        overview: { value: "Tools for builders", source },
        type: { value: "Product", source },
        logo: { value: logoUrl },
      },
      industries: [
        { name: "Defense", source },
        { name: "Software development", source },
      ],
    });
    expect(Date.parse(body.profile.overview.retrievedAt)).not.toBeNaN();
    const offline = vi.fn();
    vi.stubGlobal("fetch", offline);
    await api.get(path).expect(ok);
    const logo = await api.get(path + "/logo").expect(ok);
    expect(logo.headers["content-type"]).toBe("image/webp");
    expect(offline).not.toHaveBeenCalled();
  });

  it("Given a profile, When a refresh fails, Then prior values remain and I can retry", async () => {
    const path = await discovered();
    vi.stubGlobal("fetch", provider(logoUrl));
    const before = (
      await api
        .post(path + "/refresh")
        .send({})
        .expect(ok)
    ).body;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 500 })),
    );
    await api
      .post(path + "/refresh")
      .send({})
      .expect(unavailable);
    expect((await api.get(path)).body).toEqual(before);
    vi.stubGlobal("fetch", provider(logoUrl));
    await api
      .post(path + "/refresh")
      .send({})
      .expect(ok);
  });

  it("Given an unsafe logo, When I refresh, Then the profile keeps initials", async () => {
    const path = await discovered();
    for (const [logo, type, bytes] of [
      ["https://169.254.169.254/logo.webp", "image/webp", Buffer.from("RIFF")],
      [logoUrl, "image/svg+xml", Buffer.from("<svg/>")],
      [logoUrl, "image/png", Buffer.alloc(logoLimit)],
    ] as const) {
      Object.assign(logoReply, { type, body: bytes });
      vi.stubGlobal("fetch", provider(logo));
      const { body } = await api
        .post(path + "/refresh")
        .send({})
        .expect(ok);
      expect(body).toMatchObject({
        hasLogo: false,
        profile: { overview: { value: "Tools for builders" } },
      });
    }
    await api.get(path + "/logo").expect(notFound);
  });

  async function classified() {
    const path = await discovered();
    vi.stubGlobal("fetch", provider(logoUrl));
    const { body } = await api
      .post(path + "/refresh")
      .send({})
      .expect(ok);
    vi.unstubAllGlobals();
    const defense = body.industries.find(
      (industry: { name: string }) => industry.name === "Defense",
    );
    return { path, defense: industriesPath + "/" + defense.id };
  }

  it("Given a preferred Software and Defense employer, When I exclude Defense, Then it is excluded until I clear the exclusion", async () => {
    const { path, defense } = await classified();
    await api.patch(path).send({ preference: "preferred" }).expect(ok);
    await api.patch(defense).send({ preference: "excluded" }).expect(ok);
    expect((await api.get(path)).body).toMatchObject({
      preference: "preferred",
      effective: { preference: "excluded", cause: "Defense" },
      industries: expect.arrayContaining([
        expect.objectContaining({ name: "Defense", preference: "excluded" }),
      ]),
    });
    await api.patch(defense).send({ preference: "neutral" }).expect(ok);
    expect((await api.get(path)).body.effective).toEqual({ preference: "preferred", cause: null });
    await api.patch(path).send({ preference: "maybe" }).expect(invalid);
  });

  it("Given name exclusions, When the API starts, Then known employers become excluded and unknown names stay name exclusions", async () => {
    const path = await discovered();
    await db.$client.query(
      "INSERT INTO excluded_companies VALUES ('northwind','Northwind'), ('elsewhere','Elsewhere')",
    );
    await linkEmployers(db);
    expect((await api.get(path)).body.preference).toBe("excluded");
    await api.get(exclusionsPath).expect(ok, ["Elsewhere", "Northwind"]);
    await api
      .patch(exclusionsPath)
      .send({ company: "Northwind, Inc.", excluded: false })
      .expect(ok, ["Elsewhere"]);
    expect((await api.get(path)).body.preference).toBe("neutral");
  });

  it("Given a preferred employer, When I list recommendations, Then its roles come first", async () => {
    const other = {
      ...offer,
      company: "Contoso",
      company_slug: "contoso",
      external_id: "contoso:1",
    };
    await search(other, offer);
    const [first, second] = await api.get(opportunities).then((response) => response.body);
    await api
      .patch(employers + "/" + second.employerId)
      .send({ preference: "preferred" })
      .expect(ok);
    const [top, next] = (await api.get(opportunities)).body;
    expect([top.company, next.company]).toEqual([second.company, first.company]);
    expect(top.employerPreference).toBe("preferred");
  });

  it("Given an excluded industry, When I search again, Then its employers are skipped and clearing the exclusion restores them unread", async () => {
    const { defense } = await classified();
    await api.patch(defense).send({ preference: "excluded" }).expect(ok);
    expect(await api.get(opportunities).then((response) => response.body)).toEqual([]);
    await search(offer, {
      ...offer,
      external_id: "northwind:2",
      title: "Senior Frontend Developer",
    });
    const [run] = (await api.get(runs)).body;
    expect(run.counts).toMatchObject({ excluded: both, new: 0 });
    await api.patch(defense).send({ preference: "neutral" }).expect(ok);
    expect(await api.get(opportunities).then((response) => response.body)).toMatchObject([
      { company: "Northwind", review: "unread" },
    ]);
  });

  it("Given two providers identify one employer differently, When their roles arrive, Then both IDs lead to the same employer", async () => {
    const northwind = { title: "Engineer", description, company: "Northwind" };
    const ids = await db.transaction(async (tx) => [
      await resolveEmployer(tx, {
        ...northwind,
        employerRef: { provider: "FreeHire", id: "northwind" },
      }),
      await resolveEmployer(tx, {
        ...northwind,
        company: "Northwind Inc",
        employerRef: { provider: "JSearch", id: "nw-42" },
      }),
      await resolveEmployer(tx, {
        ...northwind,
        company: "NW Holdings",
        employerRef: { provider: "JSearch", id: "nw-42" },
      }),
      await resolveEmployer(tx, {
        ...northwind,
        company: "NW Holdings",
        employerRef: { provider: "FreeHire", id: "nw-42" },
      }),
    ]);
    const [first, second, third, fourth] = ids;
    expect([second, third]).toEqual([first, first]);
    expect(fourth).not.toBe(first);
  });

  it("Given two same-name employers with different provider IDs, When both are discovered, Then they stay separate and excluding one leaves the other", async () => {
    const canada = { ...offer, company_slug: "northwind-ca" };
    const states = {
      ...offer,
      company_slug: "northwind-us",
      external_id: "northwind:2",
      title: "Senior Frontend Developer",
    };
    await search(canada, states);
    const rows = await all();
    const ids = new Set(rows.map((row: { employerId: string }) => row.employerId));
    expect(ids.size).toBe(both);
    const [first] = rows;
    await api
      .patch(employers + "/" + first.employerId)
      .send({ preference: "excluded" })
      .expect(ok);
    const visible = (await api.get(opportunities)).body;
    expect(visible.map((row: { employerId: string }) => row.employerId)).not.toContain(
      first.employerId,
    );
    expect(visible).toHaveLength(single);
    const unnamed = await api
      .post(imports)
      .send({ text: "Writer\nNorthwind\nWrite docs" })
      .expect(ok);
    expect(unnamed.body.employerId).toBeNull();
  });

  it("Given an exclusion saved before employers existed, When the API first starts, Then the new employer shows as excluded", async () => {
    await api.post(imports).send({ text: "Engineer\nNorthwind\nBuild tools" }).expect(ok);
    await db.$client.query(
      "UPDATE opportunities SET employer_id=NULL; DELETE FROM employers; INSERT INTO excluded_companies VALUES ('northwind','Northwind')",
    );
    await linkEmployers(db);
    const [{ employerId }] = await all();
    expect((await api.get(employers + "/" + employerId)).body).toMatchObject({
      preference: "excluded",
      effective: { preference: "excluded" },
    });
    await api.get(exclusionsPath).expect(ok, ["Northwind"]);
  });

  it("Given an employer linked before provider IDs were kept, When its role is discovered again, Then it gains the ID and can be refreshed", async () => {
    const path = await discovered();
    await db.$client.query("UPDATE employers SET identities='{}'");
    await search(offer);
    vi.stubGlobal("fetch", provider(logoUrl));
    await api
      .post(path + "/refresh")
      .send({})
      .expect(ok);
  });

  it("Given a name exclusion, When a new employer with that name appears and I choose neutral, Then it is no longer excluded", async () => {
    await api.patch(exclusionsPath).send({ company: "Northwind", excluded: true }).expect(ok);
    const imported = await api
      .post(imports)
      .send({ text: "Engineer\nNorthwind\nBuild tools" })
      .expect(ok);
    const path = employers + "/" + imported.body.employerId;
    expect((await api.get(path)).body.effective.preference).toBe("excluded");
    await api.patch(path).send({ preference: "neutral" }).expect(ok);
    expect((await api.get(path)).body.effective.preference).toBe("neutral");
    await api.get(exclusionsPath).expect(ok, []);
  });

  // Resolve roles directly to state each evidence rule plainly.
  const role = (company: string, evidence: Partial<Role> = {}): Role => ({
    title: "Engineer",
    description,
    company,
    ...evidence,
  });
  const resolve = (...roles: Role[]) =>
    db.transaction(async (tx) => {
      const ids = [];
      for (const item of roles) ids.push(await resolveEmployer(tx, item));
      return ids;
    });
  // Relink roles in order, each from the employer the previous step left it on.
  const relink = (known: string | null | undefined, ...roles: Role[]) =>
    db.transaction(async (tx) => {
      const ids = [];
      for (const item of roles) ids.push((known = await relinkEmployer(tx, known, item)));
      return ids;
    });
  const ref = (id: string) => ({ provider: "FreeHire" as const, id });
  const domainOf = async (id: string | null | undefined) =>
    (await api.get(employers + "/" + id)).body.domain;

  it("Given a role with a sourced domain, When it resolves to a new or existing employer, Then the employer keeps that domain and later roles with it share the employer", async () => {
    const [created] = await resolve(role("Northwind", { employerDomain: "northwind.example" }));
    expect(await domainOf(created)).toBe("northwind.example");
    const [named, renamed] = await resolve(
      role("Contoso"),
      role("Contoso Labs", { employerDomain: "contoso.example" }),
    );
    expect(renamed).not.toBe(named);
    const [found] = await resolve(role("Contoso", { employerDomain: "contoso.example" }));
    expect(found).toBe(renamed);
    const [byName] = await resolve(role("NW Labs", { employerDomain: "northwind.example" }));
    expect(byName).toBe(created);
  });

  it("Given an employer with a sourced domain, When a role shares that domain with a different provider ID, Then it is the same employer", async () => {
    const [first, second, again] = await resolve(
      role("Northwind", { employerRef: ref("northwind-old"), employerDomain: "northwind.example" }),
      role("Northwind Group", {
        employerRef: ref("northwind"),
        employerDomain: "northwind.example",
      }),
      role("Anything", { employerRef: ref("northwind") }),
    );
    expect(second).toBe(first);
    expect(again).toBe(first);
  });

  it("Given an excluded employer with a sourced domain, When a same-name role reports a different domain, Then a new neutral employer is created", async () => {
    const [first] = await resolve(role("Northwind", { employerDomain: "northwind.example" }));
    await api
      .patch(employers + "/" + first)
      .send({ preference: "excluded" })
      .expect(ok);
    const [other] = await resolve(role("Northwind", { employerDomain: "northwind.test" }));
    expect(other).toBeTruthy();
    expect(other).not.toBe(first);
    expect((await api.get(employers + "/" + other)).body.preference).toBe("neutral");
    expect(await domainOf(other)).toBe("northwind.test");
  });

  it("Given a provider ID and a domain that point to different employers, When a role carries both, Then it stays unresolved", async () => {
    const [byId, byDomain, conflicting] = await resolve(
      role("Northwind", { employerRef: ref("northwind") }),
      role("Contoso", { employerDomain: "contoso.example" }),
      role("Northwind", { employerRef: ref("northwind"), employerDomain: "contoso.example" }),
    );
    expect(byId).not.toBe(byDomain);
    expect(conflicting).toBeNull();
  });

  it("Given a role linked by name, When it returns with a provider ID that names another employer, Then it moves to that employer", async () => {
    const [merged, holder] = await resolve(
      role("Northwind"),
      role("Northwind US", { employerRef: ref("northwind-us") }),
    );
    const [moved] = await relink(merged, role("Northwind", { employerRef: ref("northwind-us") }));
    expect(moved).toBe(holder);
  });

  it("Given a role linked to an employer, When it returns with a domain that conflicts with the employer's, Then it leaves that employer", async () => {
    const [linked] = await resolve(
      role("Northwind", { employerRef: ref("northwind-ca"), employerDomain: "northwind.ca" }),
    );
    const [kept, conflicting, other] = await relink(
      linked,
      role("Northwind"),
      role("Northwind", { employerRef: ref("northwind-ca"), employerDomain: "northwind.us" }),
      role("Northwind", { employerDomain: "northwind.us" }),
    );
    expect(kept).toBe(linked);
    expect(conflicting).toBeNull();
    expect(other).toBeTruthy();
    expect(other).not.toBe(linked);
  });

  it("Given a role linked by name, When it returns with a domain, Then its employer keeps that domain", async () => {
    const [linked] = await resolve(role("Northwind"));
    await relink(linked, role("Northwind", { employerDomain: "northwind.example" }));
    expect(await domainOf(linked)).toBe("northwind.example");
  });

  it("Given two employers whose sources report the same domain, When a role reports that domain, Then the domain is evidence, not ownership, and the role stays unresolved", async () => {
    await resolve(role("Contoso", { employerDomain: "northwind.example" }));
    const path = await discovered();
    vi.stubGlobal("fetch", provider(logoUrl));
    const { body } = await api
      .post(path + "/refresh")
      .send({})
      .expect(ok);
    expect(body.domain).toBe("northwind.example");
    const [shared] = await resolve(role("NW", { employerDomain: "northwind.example" }));
    expect(shared).toBeNull();
  });

  it("Given a refreshed profile, When another employer already reports its website domain, Then the profile still keeps that sourced domain", async () => {
    await resolve(role("Contoso", { employerDomain: "northwind.example" }));
    const path = await discovered();
    vi.stubGlobal("fetch", provider(logoUrl));
    const { body } = await api
      .post(path + "/refresh")
      .send({})
      .expect(ok);
    expect(body.domain).toBe("northwind.example");
  });

  it("Given two same-name employers and one is excluded, When a role gives only that name, Then it stays unresolved and is not excluded", async () => {
    const canada = { ...offer, company_slug: "northwind-ca" };
    const states = {
      ...offer,
      company_slug: "northwind-us",
      external_id: "northwind:2",
      title: "Staff Frontend Engineer",
    };
    await search(canada, states);
    const [excludedEmployer] = await all();
    await api
      .patch(employers + "/" + excludedEmployer.employerId)
      .send({ preference: "excluded" })
      .expect(ok);
    const anonymous = {
      ...offer,
      company_slug: undefined,
      external_id: "northwind:3",
      title: "Lead Frontend Engineer",
    };
    await search(anonymous);
    const [run] = (await api.get(runs)).body;
    expect(run.counts).toMatchObject({ new: single, excluded: 0 });
    const unresolved = (await all()).find(
      (row: { title: string }) => row.title === anonymous.title,
    );
    expect(unresolved.employerId).toBeNull();
  });

  it("Given an excluded employer, When a different employer with the same name is discovered, Then it is recommended as a new neutral employer", async () => {
    await search({ ...offer, company_slug: "northwind-ca" });
    const [first] = await all();
    await api
      .patch(employers + "/" + first.employerId)
      .send({ preference: "excluded" })
      .expect(ok);
    await search({
      ...offer,
      company_slug: "northwind-us",
      external_id: "northwind:2",
      title: "Staff Frontend Engineer",
    });
    const [run] = (await api.get(runs)).body;
    expect(run.counts).toMatchObject({ new: single, excluded: 0 });
    const [visible] = (await api.get(opportunities)).body;
    expect(visible.employerId).not.toBe(first.employerId);
    expect((await api.get(employers + "/" + visible.employerId)).body.preference).toBe("neutral");
  });

  it("Given two companies merged under one name before provider IDs were kept, When both are discovered again, Then they split and only the original keeps its preference", async () => {
    const canada = { ...offer, company_slug: "northwind-ca" };
    const states = {
      ...offer,
      company_slug: "northwind-us",
      external_id: "northwind:2",
      title: "Staff Frontend Engineer",
    };
    await search(canada, states);
    const [original] = await all();
    await db.$client.query("UPDATE opportunities SET employer_id=$1", [original.employerId]);
    await db.$client.query("DELETE FROM employers WHERE id<>$1", [original.employerId]);
    await db.$client.query("UPDATE employers SET identities='{}', preference='preferred'");
    await search(canada, states);
    const rows = await all();
    const byTitle = (title: string) => rows.find((row: { title: string }) => row.title === title);
    expect(byTitle(canada.title).employerId).toBe(original.employerId);
    const moved = byTitle(states.title).employerId;
    expect(moved).toBeTruthy();
    expect(moved).not.toBe(original.employerId);
    expect((await api.get(employers + "/" + original.employerId)).body.preference).toBe(
      "preferred",
    );
    expect((await api.get(employers + "/" + moved)).body.preference).toBe("neutral");
  });
});
