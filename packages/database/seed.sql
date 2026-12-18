-- Public careers pages checked 2026-12-17. Preserve saved jobs and their histories.
INSERT INTO jobs (url, title, company, source, description, facts) VALUES
  ('https://www.clio.com/about/careers/job_posting-3-6783/', 'Senior Software Developer (Toronto)', 'Clio', 'Direct',
   'Develop legal software with Clio’s full stack engineering teams.',
   '{"location":"Toronto, Ontario","workMode":"Hybrid","skills":["Ruby on Rails"],"responsibilities":["Review code and troubleshoot problems with engineers across teams."],"requirements":["Live in Toronto and work from the hub twice a week."]}'),
  ('https://www.atlassian.com/company/careers/details/27184', 'Senior Frontend Software Engineer', 'Atlassian', 'Direct',
   'Build the Secoda data catalog and analysis experience.',
   '{"location":"Canada","workMode":"Remote","skills":["React","TypeScript","JavaScript"],"responsibilities":["Ship search, data lineage and AI analysis interfaces."],"requirements":["Overlap working hours with the team.","At least five years building customer-facing frontend products."]}')
ON CONFLICT (url) DO NOTHING;
