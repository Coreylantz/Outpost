-- Optional local examples. Running this again preserves existing snapshots.
INSERT INTO jobs (url, title, company, description) VALUES
  ('https://studio.example/jobs/frontend', 'Senior Frontend Developer', 'Lakeview Studio',
   'Build accessible React interfaces for public libraries. Remote within Canada.'),
  ('https://atlas.example/jobs/product', 'Product Engineer', 'Atlas Bicycle Co.',
   'Work with designers to improve a bicycle route planner using TypeScript and PostgreSQL.')
ON CONFLICT (url) DO NOTHING;
