import express from "express";
import { jobsPath, job, jobInput, manualEntryCode, trackingUpdate } from "@job-hunter/contracts";
import { jobs, desc, eq, type connect } from "@job-hunter/database";
import { importPosting } from "./import";

const status = {
  created: 201,
  invalid: 400,
  forbidden: 403,
  notFound: 404,
  unsupported: 415,
  manual: 422,
  internal: 500,
};
const origins = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
]);

export function createApp(db: ReturnType<typeof connect>) {
  const app = express();
  app.use((req, res, next) => {
    if (req.hostname !== "127.0.0.1" && req.hostname !== "localhost")
      return res.sendStatus(status.forbidden);
    const origin = req.get("origin");
    if (origin && !origins.has(origin)) return res.sendStatus(status.forbidden);
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get(jobsPath, async (_req, res) => {
    res.json(await db.select().from(jobs).orderBy(desc(jobs.createdAt)));
  });
  app.use(jobsPath, express.json({ limit: "512kb" }), (req, res, next) => {
    if (!req.is("application/json")) return res.sendStatus(status.unsupported);
    next();
  });
  app.patch(jobsPath + "/:id", async (req, res) => {
    const id = job.shape.id.safeParse(req.params.id);
    const input = trackingUpdate.safeParse(req.body);
    if (!id.success || !input.success) return res.sendStatus(status.invalid);
    const where = eq(jobs.id, id.data);
    const changes = input.data;
    const saved = await db.transaction(async (tx) => {
      // Serialize moves so concurrent edits preserve the previous event and resume.
      const [current] = await tx.select().from(jobs).where(where).for("update");
      if (!current) return;
      const { stage, resumeVersion = current.resumeVersion } = changes;
      const history =
        stage && stage !== current.stage
          ? [{ stage, resumeVersion, at: new Date().toISOString() }, ...current.history]
          : undefined;
      const [updated] = await tx
        .update(jobs)
        .set({ ...changes, history })
        .where(where)
        .returning();
      return updated;
    });
    if (!saved) return res.sendStatus(status.notFound);
    return res.json(saved);
  });
  app.post(jobsPath, async (req, res) => {
    const input = jobInput.safeParse(req.body);
    if (!input.success) return res.sendStatus(status.invalid);
    const { url } = input.data;
    const find = async () => {
      const [match] = await db.select().from(jobs).where(eq(jobs.url, url));
      return match;
    };
    const existing = await find();
    if (existing) return res.json(existing);
    const snapshot =
      "title" in input.data ? input.data : await importPosting(url).catch(() => undefined);
    if (!snapshot) return res.status(status.manual).json({ code: manualEntryCode });
    const [saved] = await db
      .insert(jobs)
      .values(snapshot)
      .onConflictDoNothing({ target: jobs.url })
      .returning();
    if (saved) return res.status(status.created).json(saved);
    return res.json(await find());
  });
  const handleError: express.ErrorRequestHandler = (error, _req, res, _next) => {
    res.sendStatus(error.expose ? error.status : status.internal);
  };
  app.use(handleError);
  return app;
}
