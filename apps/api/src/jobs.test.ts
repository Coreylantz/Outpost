import { Readable } from "node:stream";
import request from "supertest";
import { afterAll, expect, it, describe, vi } from "vitest";
import {
  discoveryPath,
  exclusionsPath,
  lookupPath,
  integrationsPath,
  job,
  jobsPath,
  manualEntryCode,
} from "@job-hunter/contracts";
import { connect } from "@job-hunter/database";
import { createApp } from "./app";

const search = vi.hoisted(() => vi.fn());
vi.mock("./providers", () => ({ searchProvider: search }));
const databaseUrl = process.env.TEST_DATABASE_URL;
const invalid = 400;
const forbidden = 403;
const notFound = 404;
const unsupported = 415;
const unprocessable = 422;
const created = 201;
const ok = 200;
const url = "https://example.invalid/jobs/" + crypto.randomUUID();
const importUrl = "https://example.org/jobs/" + crypto.randomUUID();
const trackingUrl = "https://example.org/jobs/" + crypto.randomUUID();
const concurrentUrl = "https://example.org/jobs/" + crypto.randomUUID();
const fields = { title: "Developer", company: "Example", description: "Build apps" };

vi.mock("node:https", () => ({
  get(_url: URL, _options: unknown, respond: (response: Readable) => void) {
    if (_url.href === url) throw new Error("DNS failure");
    const fixture = `<script type="application/ld+json">{"@type":"JobPosting","title":"Developer","hiringOrganization":{"name":"Example"},"description":"Build apps"}</script>`;
    const response = Object.assign(Readable.from([Buffer.from(fixture)]), { statusCode: ok });
    respond(response);
    return response;
  },
}));

describe.runIf(databaseUrl)("job persistence", () => {
  if (!databaseUrl) return;
  if (new URL(databaseUrl).pathname !== "/job_hunter_test") throw Error("Use job_hunter_test");
  const db = connect(databaseUrl);
  const api = request(createApp(db));
  afterAll(async () => {
    await db.$client.query("DELETE FROM jobs WHERE url = ANY($1::text[])", [
      [url, importUrl, trackingUrl, concurrentUrl],
    ]);
    await db.$client.end();
  });

  it("imports a job from structured metadata and stores it", async () => {
    const { body } = await api.post(jobsPath).send({ url: importUrl }).expect(created);
    expect(job.parse(body)).toMatchObject({ url: importUrl, source: "Direct", ...fields });
    expect((await api.get(jobsPath).expect(ok)).body).toContainEqual(body);
  });

  it("offers manual entry and preserves the first snapshot for equivalent URLs", async () => {
    await api.post(jobsPath).send({ url }).expect(unprocessable, { code: manualEntryCode });
    const { body } = await api
      .post(jobsPath)
      .send({
        url,
        ...fields,
        description: "Build apps\nRequirements\nReact\nBenefits\nFree lunch",
      })
      .expect(created);
    expect(job.parse(body)).toMatchObject({
      url,
      source: "Manual",
      ...fields,
      facts: { requirements: ["React"] },
    });
    await api
      .post(jobsPath)
      .send({ url: url + "?utm_source=feed" })
      .expect(ok, body);
    expect((await api.get(jobsPath).expect(ok)).body).toContainEqual(body);
  });

  it("records each stage change with the resume in use and preserves notes between moves", async () => {
    const { body } = await api
      .post(jobsPath)
      .send({ url: trackingUrl, ...fields })
      .expect(created);
    const path = jobsPath + "/" + body.id;
    const applied = { stage: "Applied", resumeVersion: "General v1" };
    const details = { notes: "Ask about remote work", followUp: "2026-12-24" };
    await api
      .patch(path)
      .send({ ...applied, ...details })
      .expect(ok);
    const resumeVersion = "Developer v2";
    await api.patch(path).send({ stage: applied.stage, resumeVersion }).expect(ok);
    const moved = await api.patch(path).send({ stage: "Interview" }).expect(ok);
    const saved = job.parse(moved.body);
    expect(saved).toMatchObject({
      ...details,
      stage: "Interview",
      resumeVersion,
      history: [
        { stage: "Interview", resumeVersion, at: expect.any(String) },
        { ...applied, at: expect.any(String) },
      ],
    });
    expect((await api.get(jobsPath).expect(ok)).body).toContainEqual(saved);
    await api.patch(path).send({ followUp: null }).expect(ok);
    const cleared = await api.patch(path).send({ notes: "" }).expect(ok);
    expect(cleared.body).toMatchObject({ followUp: null, notes: "", history: saved.history });
  });

  it("preserves both stage changes when two moves overlap", async () => {
    const { body } = await api
      .post(jobsPath)
      .send({ url: concurrentUrl, ...fields })
      .expect(created);
    const path = jobsPath + "/" + body.id;
    const moves = ["Applied", "Screening"];
    await Promise.all(moves.map((stage) => api.patch(path).send({ stage }).expect(ok)));
    const result = await api.patch(path).send({ notes: "Keep history" }).expect(ok);
    const saved = job.parse(result.body);
    expect(saved.history.map((event) => event.stage).sort()).toEqual(moves);
    const [latest] = saved.history;
    expect(saved.stage).toBe(latest?.stage);
  });

  it("rejects invalid tracking edits and distinguishes a missing job", async () => {
    const path = jobsPath + "/" + crypto.randomUUID();
    await api.patch(path).send({ stage: "INVALID" }).expect(invalid);
    await api.patch(path).send({ history: [] }).expect(invalid);
    await api
      .patch(jobsPath + "/malformed")
      .send({ notes: "test" })
      .expect(invalid);
    await api.patch(path).send({ stage: "Applied" }).expect(notFound);
  });

  it("rejects untrusted origins, form posts and invalid URLs", async () => {
    await api.get(jobsPath).set("Host", "example.org").expect(forbidden);
    await api.post(jobsPath).set("Origin", "https://example.org").send({ url }).expect(forbidden);
    await api.post(jobsPath).type("form").send({ url }).expect(unsupported);
    await api.post(jobsPath).send({ url: "bad" }).expect(invalid);
    await api.post(jobsPath).send({ url: "http://127.0.0.1" }).expect(invalid);
    await api.post(jobsPath).send({ url: "file:///etc/hosts" }).expect(invalid);
  });

  it("prefers FreeHire, falls back on empty or failed searches and skips disabled providers", async () => {
    const query = { query: "Developer" };
    const free = { ...fields, url, source: "FreeHire" };
    const paid = { ...fields, url, source: "JSearch" };
    const server = request(createApp(db));
    const toggle = (name: string, enabled: boolean) =>
      server.patch(integrationsPath).send({ name, enabled }).expect(ok);
    vi.stubEnv("JSEARCH_API_KEY", "fixture");
    try {
      await toggle("FreeHire", true);
      await toggle("JSearch", true);
      await server
        .post(discoveryPath)
        .send({ ...query, provider: "JSearch" })
        .expect(invalid);
      search.mockResolvedValueOnce([free]);
      await server.post(discoveryPath).send(query).expect(ok, [free]);
      expect(search.mock.calls).toEqual([[{ ...query, provider: "FreeHire" }]]);
      search.mockResolvedValueOnce([]).mockResolvedValueOnce([paid]);
      await server.post(discoveryPath).send(query).expect(ok, [paid]);
      search.mockRejectedValueOnce(Error("upstream")).mockResolvedValueOnce([paid]);
      await server.post(discoveryPath).send(query).expect(ok, [paid]);
      await toggle("FreeHire", false);
      search.mockClear().mockResolvedValueOnce([paid]);
      await server.post(discoveryPath).send(query).expect(ok, [paid]);
      expect(search.mock.calls).toEqual([[{ ...query, provider: "JSearch" }]]);
      vi.stubEnv("JSEARCH_API_KEY", "");
      await server.post(discoveryPath).send(query).expect(forbidden);
    } finally {
      search.mockReset();
      vi.unstubAllEnvs();
      await db.$client.query("DELETE FROM integrations");
    }
  });
  it("persists opt-ins, denies disabled integrations and sanitizes upstream errors", async () => {
    const unavailable = 409;
    const gatewayError = 502;
    const query = { query: "Developer" };
    vi.stubEnv("JSEARCH_API_KEY", undefined);
    try {
      await api
        .get(integrationsPath)
        .expect(ok, { Direct: true, FreeHire: false, JSearch: false, jsearchConfigured: false });
      await api.post(discoveryPath).send(query).expect(forbidden);
      await api.get(integrationsPath).set("Host", "untrusted.example").expect(forbidden);
      await api
        .post(jobsPath)
        .send({ ...fields, url: importUrl + "/disabled", source: "Legacy" })
        .expect(invalid);
      await api
        .patch(integrationsPath)
        .type("form")
        .send({ name: "Direct", enabled: false })
        .expect(unsupported);
      await api
        .patch(integrationsPath)
        .send({ name: "JSearch", enabled: true })
        .expect(unavailable);
      await api
        .patch(integrationsPath)
        .set("Origin", "https://example.org")
        .send({ name: "FreeHire", enabled: true })
        .expect(forbidden);
      await api.patch(integrationsPath).send({ name: "FreeHire", enabled: true }).expect(ok);
      const next = request(createApp(db));
      await next
        .post(discoveryPath)
        .send({ ...query, notes: "private" })
        .expect(invalid);
      expect(search).not.toHaveBeenCalled();
      search
        .mockResolvedValueOnce([{ url, ...fields, source: "FreeHire" }])
        .mockRejectedValueOnce(Error("secret"));
      await next
        .post(discoveryPath)
        .send(query)
        .expect(ok, [{ url, ...fields, source: "FreeHire" }]);
      const failure = await next.post(discoveryPath).send(query).expect(gatewayError);
      expect(failure.text).not.toContain("secret");
      const rateLimited = 429;
      const allowedPerMinute = 10;
      search.mockResolvedValue([]);
      for (let count = 0; count < allowedPerMinute; count++)
        await api.post(discoveryPath).send(query).expect(ok);
      await api.post(discoveryPath).send(query).expect(rateLimited);
      await api.patch(integrationsPath).send({ name: "FreeHire", enabled: false }).expect(ok);
      await next.post(discoveryPath).send(query).expect(forbidden);
      await api.patch(integrationsPath).send({ name: "Direct", enabled: false }).expect(ok);
      await next
        .post(jobsPath)
        .send({ url: importUrl + "/disabled" })
        .expect(unprocessable);
      await next
        .post(jobsPath)
        .send({ url: importUrl + "/disabled", ...fields, source: "Paste" })
        .expect(created);
    } finally {
      vi.unstubAllEnvs();
      await db.$client.query("DELETE FROM jobs WHERE url=$1", [importUrl + "/disabled"]);
      await db.$client.query("DELETE FROM integrations");
    }
  });

  it("requires FreeHire consent for employer lookups and declines ambiguous matches", async () => {
    const server = request(createApp(db));
    const input = {
      company: "Studio, Inc.",
      title: "Senior React Frontend Engineer Toronto",
      location: "Toronto, Canada",
    };
    const candidate = {
      ...fields,
      company: "Studio",
      title: "Senior Frontend Engineer - Hospitality",
      facts: { location: input.location, skills: ["React"] },
      url: "https://job-boards.greenhouse.io/studio/jobs/123",
    };
    try {
      await server.patch(integrationsPath).send({ name: "FreeHire", enabled: false });
      await server.post(lookupPath).send(input).expect(forbidden);
      await server.patch(integrationsPath).send({ name: "FreeHire", enabled: true });
      search
        .mockResolvedValueOnce([candidate])
        .mockResolvedValueOnce([candidate, { ...candidate, url: candidate.url + "4" }]);
      await server.post(lookupPath).send(input).expect(ok, { url: candidate.url });
      const result = await server.post(lookupPath).send(input).expect(ok);
      expect(result.body).toBeNull();
    } finally {
      search.mockReset();
      await db.$client.query("DELETE FROM integrations");
    }
  });

  it("persists company exclusions across providers and leaves manual imports available", async () => {
    const company = "Example Studio";
    const blocked = { ...fields, company: "EXAMPLE  Studio, Inc.", url };
    const other = { ...fields, company: "Example Studio Labs", url: trackingUrl };
    const manualUrl = url + "/manual";
    vi.stubEnv("JSEARCH_API_KEY", "fixture");
    try {
      await api.patch(exclusionsPath).send({ company: "  ", excluded: true }).expect(invalid);
      await api.patch(exclusionsPath).send({ company, excluded: true }).expect(ok, [company]);
      const server = request(createApp(db));
      await server
        .patch(exclusionsPath)
        .send({ company: blocked.company, excluded: true })
        .expect(ok, [company]);
      await server.get(exclusionsPath).expect(ok, [company]);
      await server.patch(integrationsPath).send({ name: "FreeHire", enabled: true }).expect(ok);
      await server.post(lookupPath).send({ company, title: fields.title }).expect(ok, "null");
      expect(search).not.toHaveBeenCalled();
      search.mockResolvedValue([blocked, other]);
      const query = { query: "Developer" };
      await server.post(discoveryPath).send(query).expect(ok, [other]);
      expect(search).toHaveBeenCalledWith({ ...query, provider: "FreeHire" });
      await server.patch(integrationsPath).send({ name: "FreeHire", enabled: false }).expect(ok);
      await server.patch(integrationsPath).send({ name: "JSearch", enabled: true }).expect(ok);
      await server.post(discoveryPath).send(query).expect(ok, [other]);
      await server
        .post(jobsPath)
        .send({ ...blocked, url: manualUrl })
        .expect(created);
      await server
        .patch(exclusionsPath)
        .send({ company: blocked.company, excluded: false })
        .expect(ok, []);
      await server.post(discoveryPath).send(query).expect(ok, [blocked, other]);
    } finally {
      vi.unstubAllEnvs();
      search.mockReset();
      await db.$client.query("DELETE FROM integrations");
      await db.$client.query("DELETE FROM jobs WHERE url=$1", [manualUrl]);
      await api.patch(exclusionsPath).send({ company, excluded: false });
    }
  });
});
