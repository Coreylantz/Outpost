-- Fictional examples. Reseeding preserves edits and application history.
INSERT INTO jobs (url, title, company, source, description, facts) VALUES
  ('https://example.org/jobs/maps', 'Software Developer', 'Example Maps', 'Manual',
   'Help riders plan accessible trips across Toronto.',
   '{"location":"Toronto, Ontario","workMode":"Hybrid","skills":["Ruby on Rails"]}'),
  ('https://example.org/jobs/guides', 'Frontend Engineer', 'Example Guides', 'Manual',
   'Build a searchable field guide for Canadian birdwatchers.',
   '{"location":"Canada","workMode":"Remote","skills":["React","TypeScript"]}')
ON CONFLICT (url) DO NOTHING;
