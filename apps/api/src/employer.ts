import { intermediary, type EmployerQuery, type Posting } from "@job-hunter/contracts";

export function companyName(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/,?\s+(inc|llc|ltd|corp|corporation)\.?$/, "")
    .trim();
}

export function isEmployerBoard(url: string) {
  return /(^|\.)(greenhouse\.io|lever\.co|myworkdayjobs\.com|ashbyhq\.com|icims\.com)$/i.test(
    new URL(url).hostname,
  );
}

function role(title: string, location: string, skills: string[]) {
  const [city] = location.toLowerCase().split(",");
  return title
    .toLowerCase()
    .replace(/\bfront[- ]end\b/g, "frontend")
    .split(/\s+/)
    .filter((word) => word !== city && !skills.includes(word))
    .join(" ");
}

export function employerLink(input: EmployerQuery, matches: Posting[]) {
  const candidates = matches.filter((item) => {
    if (intermediary(item.url) || companyName(item.company) !== companyName(input.company))
      return false;
    const location = item.facts?.location;
    if (input.location && location && location.toLowerCase() !== input.location.toLowerCase())
      return false;
    if (input.title.toLowerCase() === item.title.toLowerCase()) return true;
    if (!input.location || !location || !isEmployerBoard(item.url)) return false;
    // An aggregator may add a technology and city where the employer names a team.
    const [baseTitle] = item.title.split(/\s+[-–—]\s+/);
    const skills = item.facts?.skills?.map((skill) => skill.toLowerCase()) ?? [];
    const original = role(input.title, location, skills);
    return original && baseTitle && original === role(baseTitle, location, skills);
  });
  const [only, other] = candidates;
  return only && !other ? { url: only.url } : null;
}
