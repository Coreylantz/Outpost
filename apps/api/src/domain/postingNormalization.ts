import { load } from "cheerio";
import { createHash } from "node:crypto";

import { maxLabelLength, maxSkills, maxHighlights, type Posting } from "@outpost/contracts";

const start = 0;
const summaryLength = 360;

function field(value: unknown) {
  if (typeof value !== "string") return;
  return value.replace(/\s+/g, " ").trim().slice(start, maxLabelLength) || undefined;
}

function list(value: unknown, limit = maxHighlights) {
  const items = [value]
    .flat()
    .map(field)
    .filter((item): item is string => !!item);
  return items.length ? [...new Set(items)].slice(start, limit) : undefined;
}

type Metadata = Partial<Record<keyof NonNullable<Posting["facts"]>, unknown>>;

export function normalize<T extends { description: string; facts?: Posting["facts"] }>(
  item: T,
  metadata: Metadata = item.facts ?? {},
) {
  let text = item.description;
  if (text.includes(">") && /<[a-z]/i.test(text)) {
    const $ = load(text);
    $("script,style,noscript").remove();
    $("p,li,br,div,h1,h2,h3,h4").after("\n");
    text = $.root().text();
  }
  // Provider Markdown puts bullet markers on their own lines and wraps prose.
  if (/^\* *$/m.test(text)) {
    text = text
      .replace(/\r/g, "")
      .replace(/^\* *\n/gm, "• ")
      .replace(/([^\n*:-])\n(?=[a-z])/g, "$1 ");
  }
  const overview: string[] = [];
  const duties: string[] = [];
  const requirements: string[] = [];
  let section = overview;
  for (const line of text.split(/\r?\n/)) {
    const part = line
      .replaceAll("\u200b", "")
      .trim()
      .replace(/^[-*•#]+\s*/, "")
      .replace(/\*+$/, "")
      .trim();
    if (!part || /^(overview|job description|minimum qualifications):?$/i.test(part)) continue;
    if (
      /^(benefits|perks|compensation|equal opportunity|what we offer|what you will find)\b/i.test(
        part,
      )
    )
      break;
    if (/^(summary|about the role|your future org|your future team):?$/i.test(part)) {
      overview.length = start;
      section = overview;
    } else if (
      /^(responsibilities|what you[’']ll do|in this role,? you will|a day in the life)/i.test(part)
    ) {
      section = duties;
    } else if (
      /^(requirements|qualifications|what you[’']ll bring|what you may have|what we[’']re looking for|your background)/i.test(
        part,
      )
    ) {
      section = requirements;
    } else section.push(part);
  }
  const summary =
    overview.join("\n") ||
    duties[start] ||
    requirements[start] ||
    text.trim() ||
    "No overview provided.";
  const description =
    summary.length > summaryLength
      ? summary
          .slice(start, summaryLength)
          .replace(/\s+\S*$/, "")
          .replace(/…$/, "") + "…"
      : summary;
  const mode = field(metadata.workMode)?.toLowerCase();
  const facts = {
    ...item.facts,
    location: field(metadata.location),
    workMode: mode && mode.replace(/^./, (letter) => letter.toUpperCase()),
    employment: field(metadata.employment),
    skills: list(metadata.skills, maxSkills),
    responsibilities: list(metadata.responsibilities) ?? list(duties),
    requirements: list(metadata.requirements) ?? list(requirements),
  };
  return { ...item, description, ...(Object.values(facts).some(Boolean) ? { facts } : {}) };
}

export function fingerprint(text: string) {
  return createHash("sha256").update(text.toLowerCase().replace(/\s+/g, " ").trim()).digest("hex");
}

export const frontendPattern = /front[ -]end/g;
export const frontend = "frontend";
export const lower = (value: string) =>
  value.trim().toLowerCase().replace(frontendPattern, frontend);
