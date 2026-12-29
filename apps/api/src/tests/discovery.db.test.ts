import { indexExistingJobs } from "../repositories/opportunities.repository";
import { afterAll, afterEach, describe, it, vi, expect } from "vitest";
import request from "supertest";
import { connect } from "@outpost/database";
import { dueSlot } from "../domain/scheduling";
import { runDiscovery } from "../services/discovery.service";
import { createApp } from "../app";
import {
  integrationsPath,
  exclusionsPath,
  jobsPath,
  preferencesPath as preferences,
  runsPath as runs,
  importsPath as imports,
  opportunitiesPath as opportunities,
} from "@outpost/contracts";

const databaseUrl = process.env.TEST_DATABASE_URL;
const single = 1,
  empty = 0,
  twoRuns = 2,
  threeRuns = 3,
  gone = 410;
const ok = 200,
  invalid = 400,
  conflict = 409;
const profile = {
  roles: ["frontend"],
  seniority: ["senior"],
  locations: ["Toronto"],
  remoteCanada: true,
  keywords: ["React", "TypeScript"],
  schedule: "twice",
};
const offer = {
  title: "Senior Frontend Engineer",
  company: "Studio",
  source: "greenhouse",
  source_type: "ats",
  external_id: "studio:123",
  description: "Build tools for developers",
  location: "Toronto, Canada",
  countries: ["ca"],
  category: "frontend",
  experience_level: "senior",
  skills: [..."abcdefghijklm", "TypeScript", "React"],
  posted_at: "2026-12-01T00:00:00Z",
};
describe.runIf(databaseUrl)("saved discovery", () => {
  if (!databaseUrl || new URL(databaseUrl).pathname !== "/outpost_test")
    throw Error("test database required");
  const db = connect(databaseUrl);
  const api = request(createApp(db));
  it("continues after a full provider page with invalid records", async () => {
    await setup();
    const size = 20;
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ data: Array(size).fill(null) }))
      .mockResolvedValueOnce(Response.json({ data: [offer] }));
    vi.stubGlobal("fetch", fetcher);
    expect((await api.post(runs)).body.counts.new).toBe(single);
    expect(fetcher).toHaveBeenCalledTimes(twoRuns);
  });
  it("reviews one opportunity without indexing unrelated tracker entries", async () => {
    const saved = await api
      .post(imports)
      .send({ text: "Engineer\nStudio\nDevelop tools" })
      .expect(ok);
    const {
      rows: [job],
    } = await db.$client.query(
      "INSERT INTO jobs(title,company,description) VALUES ('Other','Elsewhere','Unrelated') RETURNING id",
    );
    try {
      await api
        .patch(opportunities + "/" + saved.body.id)
        .send({ review: "reviewed" })
        .expect(ok);
      const index = await api.get(opportunities + "?all=true");
      expect(index.body.some((item: { jobId: string }) => item.jobId === job.id)).toBe(false);
      await indexExistingJobs(db);
      await indexExistingJobs(db);
      expect(
        (await api.get(opportunities + "?all=true")).body.filter(
          (item: { jobId: string }) => item.jobId === job.id,
        ),
      ).toHaveLength(single);
    } finally {
      await db.$client.query("DELETE FROM jobs WHERE id=$1", [job.id]);
    }
  });
  it("ranks preferred criteria without dropping otherwise eligible jobs with missing evidence", async () => {
    await setup();
    const preferred = {
      roles: ["engineer"],
      locations: ["Toronto"],
      seniority: ["senior"],
      workModes: ["remote"],
      minimumAnnualCad: 100000,
    };
    await api
      .put(preferences)
      .send({ ...profile, preferred })
      .expect(ok);
    const top = {
      ...offer,
      work_mode: "remote",
      enrichment: {
        salary_min: 105000,
        salary_max: 130000,
        salary_currency: "CAD",
        salary_period: "year",
      },
    };
    const other = {
      ...offer,
      title: "Frontend Developer",
      experience_level: null,
      external_id: "studio:2",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: [top, other] })),
    );
    await api.post(runs).expect(ok);
    expect((await api.get(opportunities)).body).toMatchObject([
      {
        title: top.title,
        matchedPreferences: ["roles", "seniority", "locations", "workModes", "minimumAnnualCad"],
      },
      { title: other.title, matchedPreferences: ["locations"] },
    ]);
  });
  async function setup() {
    await api.put(preferences).send(profile).expect(ok);
    await api.patch(integrationsPath).send({ name: "FreeHire", enabled: true }).expect(ok);
  }
  afterEach(async () => {
    vi.unstubAllGlobals();
    await db.$client.query(
      "DELETE FROM integrations; DELETE FROM excluded_companies; DELETE FROM discovery_runs; DELETE FROM discovery_preferences; DELETE FROM opportunities; DELETE FROM employers; DELETE FROM industries",
    );
  });
  afterAll(async () => {
    await db.$client.end();
  });
  it("holds a matching branded listing on a second company board for confirmation", async () => {
    await setup();
    const role = { ...offer, title: offer.title + " - Studio" };
    const parent = {
      ...role,
      company: "Group",
      external_id: "group:123",
      description: "Group introduction. Build tools for developers",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: [role, parent] })),
    );
    expect((await api.post(runs)).body.counts).toMatchObject({ new: 1, unresolved: 1 });
  });
  it("preserves tracked history through closure and reopening and blocks untrusted links", async () => {
    await setup();
    const url = "https://job-boards.greenhouse.io/studio/jobs/123";
    const page = { id: 123, title: offer.title, company_name: offer.company, absolute_url: url };
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ data: [offer] }))
      .mockResolvedValueOnce(new Response(null, { status: 410 }))
      .mockResolvedValueOnce(Response.json(page))
      .mockResolvedValueOnce(new Response(null));
    vi.stubGlobal("fetch", fetcher);
    const other = await api
      .post(imports)
      .send({
        text: "Engineer\nAnother\nBuild apps",
        url: "https://en-ca.whatjobs.com/jobs/example",
      })
      .expect(ok);
    const unavailable = 404;
    await api.get(opportunities + "/" + other.body.id + "/open").expect(unavailable);
    expect(fetcher).not.toHaveBeenCalled();
    await api.post(runs).expect(ok);
    const [row] = (await api.get(opportunities)).body;
    const path = opportunities + "/" + row.id;
    const saved = await api.patch(path).send({ review: "saved" }).expect(ok);
    const jobPath = jobsPath + "/" + saved.body.jobId;
    try {
      await api.patch(jobPath).send({ stage: "Applied", notes: "Follow up" }).expect(ok);
      await api.get(jobPath + "/open").expect(gone);
      const checked = await api
        .post(path + "/verify")
        .send({})
        .expect(ok);
      expect(checked.body).toMatchObject({ availability: "open", review: "saved" });
      expect((await api.get(jobsPath)).body).toContainEqual(
        expect.objectContaining({
          id: saved.body.jobId,
          stage: "Applied",
          notes: "Follow up",
          history: [expect.objectContaining({ stage: "Applied" })],
        }),
      );
    } finally {
      await db.$client.query("DELETE FROM jobs WHERE id=$1", [saved.body.jobId]);
    }
  });
  it("blocks redirected destinations even when the employer API confirms the role", async () => {
    await setup();
    const url = "https://job-boards.greenhouse.io/studio/jobs/123";
    const page = { id: 123, title: offer.title, company_name: offer.company, absolute_url: url };
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ data: [offer] }))
      .mockResolvedValueOnce(Response.json(page))
      .mockResolvedValueOnce(Response.redirect("https://example.org/"));
    vi.stubGlobal("fetch", fetcher);
    await api.post(runs).expect(ok);
    const [row] = (await api.get(opportunities)).body;
    const unavailable = 404;
    await api.get(opportunities + "/" + row.id + "/open").expect(unavailable);
    expect(fetcher).toHaveBeenLastCalledWith(url, expect.objectContaining({ redirect: "error" }));
  });
  it("limits repeated manual runs", async () => {
    await setup();
    const limit = 10,
      limited = 429;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: [] })),
    );
    for (const attempt of Array.from({ length: limit }).keys())
      expect((await api.post(runs)).status, String(attempt)).toBe(ok);
    await api.post(runs).expect(limited);
  });
  it("recognizes the same employer requisition from careers and hiring platform feeds", async () => {
    await setup();
    const careers = {
      ...offer,
      company: "careers.studio.com",
      external_id: "careers.studio.com:REQ123456EXT",
      source: "company",
      source_type: "company",
    };
    const ats = {
      ...offer,
      external_id: "studio.wd3.myworkdayjobs.com/site:/job/Toronto/Senior_REQ123456",
      source: "workday",
      location: "Toronto",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: [careers, ats] })),
    );
    expect((await api.post(runs)).body.counts.new).toBe(single);
    expect((await api.get(opportunities)).body).toHaveLength(single);
  });
  it("retains deliberate imports for excluded employers without recommending them from the feed", async () => {
    await setup();
    await api.patch(exclusionsPath).send({ company: offer.company, excluded: true });
    await api
      .post(imports)
      .send({
        text: "Engineer\nStudio\nBuild apps",
        url: "https://www.linkedin.com/jobs/view/123/",
      })
      .expect(ok);
    expect((await api.get(opportunities)).body).toMatchObject([
      { company: offer.company, url: null },
    ]);
  });
  it("rejects explicit geographic exclusions and reconsiders known roles once when criteria change", async () => {
    await setup();
    const other = { ...offer, location: "Outside the US or Canada", work_mode: "remote" };
    const local = {
      ...offer,
      location: "Remote Canada",
      external_id: "studio:456",
      work_mode: "remote",
    };
    const ottawa = { ...offer, location: "Ottawa", external_id: "studio:789" };
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ data: [other, local, ottawa] }))
        .mockImplementation(async () => Response.json({ data: [] })),
    );
    expect((await api.post(runs)).body.counts.new).toBe(single);
    await api.put(preferences).send({ ...profile, locations: ["Ottawa"] });
    expect((await api.get(opportunities)).body).toHaveLength(twoRuns);
    expect((await api.post(runs)).body.counts.new).toBe(empty);
    expect((await api.get(opportunities)).body).toHaveLength(twoRuns);
  });
  it("filters confirmed pay mismatches, keeps unknown pay and separates distinct openings", async () => {
    await setup();
    await api.put(preferences).send({ ...profile, minimumAnnualCad: 100000 });
    const low = {
      ...offer,
      enrichment: {
        salary_min: 70000,
        salary_max: 90000,
        salary_currency: "CAD",
        salary_period: "year",
      },
    };
    const other = { ...offer, external_id: "studio:234", description: "Build checkout" };
    const another = { ...offer, external_id: "studio:345", description: "Build search" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ data: [low, other, another, { ...another, external_id: "studio:999" }] }),
      ),
    );
    expect((await api.post(runs)).body.counts).toMatchObject({
      new: 2,
      excluded: 1,
      unresolved: 1,
    });
  });
  it("shares overlapping work and retries after a failed source without losing previous matches", async () => {
    await setup();
    let fail!: () => void;
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ data: [offer] }))
      .mockImplementationOnce(() => {
        return new Promise((_, reject) => {
          fail = () => reject(Error("unavailable"));
        });
      })
      .mockResolvedValueOnce(Response.json({ data: [] }));
    vi.stubGlobal("fetch", fetcher);
    await api.post(runs).expect(ok);
    const run = runDiscovery(db, "scheduled");
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(twoRuns));
    expect(await runDiscovery(db, "manual")).toEqual({ running: true });
    fail();
    expect(await run).toMatchObject({ status: "failed" });
    await api.post(runs).expect(ok);
    expect((await api.get(opportunities)).body).toHaveLength(single);
  });

  it("requires a saved profile and refuses search overrides", async () => {
    await api.post(runs).expect(conflict);
    await api
      .put(preferences)
      .send({ ...profile, roles: [] })
      .expect(invalid);
    await api.put(preferences).send(profile).expect(ok);
    expect((await api.get(preferences)).body).toMatchObject(profile);
    await api.post(runs).send({ query: "another role" }).expect(invalid);
    await api.post(runs).expect(conflict);
  });
  it("knows a role once, keeps all skills and honors dismissal after restart", async () => {
    await setup();
    const fetcher = vi.fn(async () =>
      Response.json({
        data: [
          offer,
          { ...offer, external_id: "studio:555", location: "Ottawa" },
          { ...offer, company: "Blocked", external_id: "blocked:1" },
          { ...offer, source_type: "aggregator", external_id: "copy:1" },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    await api.patch(exclusionsPath).send({ company: "Blocked", excluded: true }).expect(ok);
    const first = await api.post(runs).expect(ok);
    expect(first.body.counts).toMatchObject({ new: 1, excluded: 2, unresolved: 1 });
    const [row] = (await api.get(opportunities)).body;
    expect(row.facts.skills).toContain("TypeScript");
    expect(row.url).toBeNull();
    await api
      .patch(opportunities + "/" + row.id)
      .send({ review: "reviewed" })
      .expect(ok);
    await api
      .patch(opportunities + "/" + row.id)
      .send({ review: "dismissed" })
      .expect(ok);
    const restarted = request(createApp(db));
    expect((await restarted.post(runs)).body.counts.new).toBe(empty);
    await restarted.get(opportunities).expect(ok, []);
    expect((await restarted.get(runs)).body).toHaveLength(twoRuns);
  });

  it("returns a dismissed match to new matches when the dismissal is undone", async () => {
    await setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: [offer] })),
    );
    await api.post(runs).expect(ok);
    const [row] = (await api.get(opportunities)).body;
    const path = opportunities + "/" + row.id;
    await api.patch(path).send({ review: "dismissed" }).expect(ok);
    await api.patch(path).send({ review: "unread" }).expect(ok);
    expect((await api.get(opportunities)).body).toMatchObject([{ id: row.id, review: "unread" }]);
  });

  it("imports paste without a URL once and keeps one tracker record", async () => {
    const text = "Engineer\nStudio\nDevelop tools";
    const one = await api.post(imports).send({ text }).expect(ok);
    const two = await api.post(imports).send({ text }).expect(ok);
    expect(two.body.id).toBe(one.body.id);
    expect(one.body.url).toBeNull();
    const path = opportunities + "/" + one.body.id;
    const saved = await api.patch(path).send({ review: "saved" }).expect(ok);
    expect(saved.body.jobId).toBeTruthy();
    expect((await api.patch(path).send({ review: "saved" })).body.jobId).toBe(saved.body.jobId);
    await db.$client.query("DELETE FROM jobs WHERE id=$1", [saved.body.jobId]);
  });
  it("recognizes a canonical import in discovery and preserves its review", async () => {
    await setup();
    const role = {
      title: offer.title,
      company: offer.company,
      description: offer.description,
      url: "https://job-boards.greenhouse.io/studio/jobs/123?utm_source=test",
    };
    const imported = await api.post(imports).send(role).expect(ok);
    await api
      .patch(opportunities + "/" + imported.body.id)
      .send({ review: "dismissed" })
      .expect(ok);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: [offer] })),
    );
    const run = await api.post(runs).expect(ok);
    expect(run.body.counts).toMatchObject({ new: 0, known: 1 });
  });

  it("catches up only once per Toronto slot after a restart and keeps manual runs independent", async () => {
    await setup();
    const fetcher = vi.fn(async () => Response.json({ data: [offer] }));
    vi.stubGlobal("fetch", fetcher);
    const morning = new Date("2026-12-18T13:00:00Z");
    expect(dueSlot(morning, "paused")).toBeUndefined();
    expect(dueSlot(new Date("2026-07-15T20:00:00Z"), "daily")).toBe("2026-07-15-08");
    expect(dueSlot(morning, "twice")).toBe("2026-12-18-08");
    expect(dueSlot(new Date("2026-07-15T20:00:00Z"), "twice")).toBe("2026-07-15-16");
    await runDiscovery(db, "scheduled", morning);
    const restarted = connect(databaseUrl);
    try {
      await runDiscovery(restarted, "scheduled", morning);
      await api.post(runs).expect(ok);
      await runDiscovery(restarted, "scheduled", new Date("2026-12-18T21:00:00Z"));
      expect(fetcher.mock.calls).toHaveLength(threeRuns);
    } finally {
      await restarted.$client.end();
    }
  });
  it("withholds unverified links, checks again before opening and keeps closed roles out", async () => {
    await setup();
    const url = "https://job-boards.greenhouse.io/studio/jobs/123";
    const page = { id: 123, title: offer.title, company_name: offer.company, absolute_url: url };
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ data: [offer] }))
        .mockResolvedValueOnce(Response.json(page))
        .mockResolvedValueOnce(new Response(null))
        .mockResolvedValueOnce(new Response(null, { status: 410 })),
    );
    await api.post(runs).expect(ok);
    const [row] = (await api.get(opportunities)).body;
    const path = opportunities + "/" + row.id;
    const checked = await api
      .post(path + "/verify")
      .send({})
      .expect(ok);
    expect(checked.body.availability).toBe("open");
    expect(checked.body.url).toBe(path + "/open");
    await api.get(path + "/open").expect(gone);
    await api.get(opportunities).expect(ok, []);
    expect((await api.get(path)).body.availability).toBe("closed");
  });
});
