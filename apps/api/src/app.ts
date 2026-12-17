import express from "express";
import { jobsPath, jobInput, manualEntryCode } from "@job-hunter/contracts";
import { jobs, desc, eq, type connect } from "@job-hunter/database";
import { importPosting } from "./import";

const status = {
  created: 201,
  invalid: 400,
  forbidden: 403,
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
  app.post(jobsPath, express.json({ limit: "512kb" }), async (req, res) => {
    if (!req.is("application/json")) return res.sendStatus(status.unsupported);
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
