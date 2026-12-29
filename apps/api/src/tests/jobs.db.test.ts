import { Readable } from "node:stream";
import request from "supertest";
import { afterAll, expect, it, describe, vi } from "vitest";
import {
  discoveryPath,
  exclusionsPath,
  preferencesPath,
  integrationsPath,
  job,
  jobsPath,
  manualEntryCode,
} from "@outpost/contracts";
import { connect } from "@outpost/database";
import { createApp } from "../app";

const search = vi.hoisted(() => vi.fn());
vi.mock(import("../integrations/freeHire"), async (original) => ({
  ...(await original()),
  searchFreeHire: search,
}));
const databaseUrl = process.env.TEST_DATABASE_URL;
const invalid = 400;
const unavailable = 409;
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
  if (new URL(databaseUrl).pathname !== "/outpost_test") throw Error("Use outpost_test");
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
    expect(job.parse(body)).toMatchObject({
      url: jobsPath + "/" + body.id + "/open",
      source: "Direct",
      ...fields,
    });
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
      url: expect.stringContaining("/open"),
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

  it.each([jobsPath, integrationsPath, exclusionsPath])(
    "reads %s without parsing a request body",
    async (path) => {
      await api.get(path).type("json").send("{").expect("Cache-Control", "no-store").expect(ok);
    },
  );

  it("rejects untrusted origins, form posts and invalid URLs", async () => {
    await api.get(jobsPath).set("Host", "example.org").expect(forbidden);
    await api.post(jobsPath).set("Origin", "https://example.org").send({ url }).expect(forbidden);
    await api.post(jobsPath).type("form").send({ url }).expect(unsupported);
    await api.post(jobsPath).send({ url: "bad" }).expect(invalid);
    await api.post(jobsPath).send({ url: "http://127.0.0.1" }).expect(invalid);
    await api.post(jobsPath).send({ url: "file:///etc/hosts" }).expect(invalid);
  });

  const integrationSettings = {
    Direct: { enabled: true, setupComplete: true },
    FreeHire: { enabled: false, setupComplete: true },
    JSearch: { enabled: false, setupComplete: false },
  };

  it("rejects a paid provider override without contacting it even with a key", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    vi.stubEnv("JSEARCH_API_KEY", "fixture");
    try {
      await api
        .post(discoveryPath)
        .send({ provider: "JSearch", query: "Developer" })
        .expect(invalid);
      expect(fetcher).not.toHaveBeenCalled();
      expect(search).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("rejects paid discovery even when configured", async () => {
    vi.stubEnv("JSEARCH_API_KEY", "fixture");
    try {
      await api
        .patch(integrationsPath)
        .send({ name: "JSearch", enabled: true })
        .expect(unavailable);
      await api.get(integrationsPath).expect(ok, integrationSettings);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("persists opt-ins, denies disabled integrations and sanitizes upstream errors", async () => {
    const gatewayError = 502;
    const query = { query: "Developer" };
    vi.stubEnv("JSEARCH_API_KEY", undefined);
    try {
      await api.get(integrationsPath).expect(ok, integrationSettings);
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
      await api
        .patch(integrationsPath)
        .send({ name: "FreeHire", enabled: true })
        .expect(ok, {
          ...integrationSettings,
          FreeHire: { enabled: true, setupComplete: true },
        });
      const next = request(createApp(db));
      await next
        .post(discoveryPath)
        .send({ ...query, notes: "private" })
        .expect(invalid);
      expect(search).not.toHaveBeenCalled();
      await api
        .put(preferencesPath)
        .send({ roles: ["Developer"] })
        .expect(ok);
      search.mockRejectedValueOnce(Error("secret"));
      const failure = await next.post(discoveryPath).send(query).expect(gatewayError);
      expect(failure.text).not.toContain("secret");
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
      await db.$client.query(
        "DELETE FROM integrations;DELETE FROM discovery_preferences; DELETE FROM discovery_runs",
      );
    }
  });

  it("persists company exclusions across providers and leaves manual imports available", async () => {
    const company = "Example Studio " + crypto.randomUUID();
    const blocked = {
      ...fields,
      company: company.toUpperCase().replace(" ", "  ") + ", Inc.",
      url,
    };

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
      await server
        .post(jobsPath)
        .send({ ...blocked, url: manualUrl })
        .expect(created);
      await server
        .patch(exclusionsPath)
        .send({ company: blocked.company, excluded: false })
        .expect(ok, []);
    } finally {
      vi.unstubAllEnvs();
      search.mockReset();
      await db.$client.query(
        "DELETE FROM integrations;DELETE FROM discovery_preferences; DELETE FROM discovery_runs",
      );
      await db.$client.query("DELETE FROM jobs WHERE url=$1", [manualUrl]);
      await api.patch(exclusionsPath).send({ company, excluded: false });
    }
  });
});
