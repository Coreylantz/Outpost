import { Readable } from "node:stream";
import request from "supertest";
import { afterAll, expect, it, describe, vi } from "vitest";
import { job, jobsPath, manualEntryCode } from "@job-hunter/contracts";
import { connect } from "@job-hunter/database";
import { createApp } from "./app";

const databaseUrl = process.env.TEST_DATABASE_URL;
const invalid = 400;
const forbidden = 403;
const unsupported = 415;
const unprocessable = 422;
const created = 201;
const ok = 200;
const url = "https://example.invalid/jobs/" + crypto.randomUUID();
const importUrl = "https://example.org/jobs/" + crypto.randomUUID();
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
    await db.$client.query("DELETE FROM jobs WHERE url IN ($1,$2)", [url, importUrl]);
    await db.$client.end();
  });

  it("imports a job from structured metadata and stores it", async () => {
    const { body } = await api.post(jobsPath).send({ url: importUrl }).expect(created);
    expect(job.parse(body)).toMatchObject({ url: importUrl, ...fields });
    expect((await api.get(jobsPath).expect(ok)).body).toContainEqual(body);
  });

  it("offers manual entry and preserves the first snapshot for equivalent URLs", async () => {
    await api.post(jobsPath).send({ url }).expect(unprocessable, { code: manualEntryCode });
    const { body } = await api
      .post(jobsPath)
      .send({ url, ...fields })
      .expect(created);
    expect(job.parse(body)).toMatchObject({ url, ...fields });
    await api
      .post(jobsPath)
      .send({ url: url + "?utm_source=feed" })
      .expect(ok, body);
    expect((await api.get(jobsPath).expect(ok)).body).toContainEqual(body);
  });

  it("rejects untrusted origins, form posts and invalid URLs", async () => {
    await api.get(jobsPath).set("Host", "example.org").expect(forbidden);
    await api.post(jobsPath).set("Origin", "https://example.org").send({ url }).expect(forbidden);
    await api.post(jobsPath).type("form").send({ url }).expect(unsupported);
    await api.post(jobsPath).send({ url: "bad" }).expect(invalid);
    await api.post(jobsPath).send({ url: "http://127.0.0.1" }).expect(invalid);
    await api.post(jobsPath).send({ url: "file:///etc/hosts" }).expect(invalid);
  });
});
