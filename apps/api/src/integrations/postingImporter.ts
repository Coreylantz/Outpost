import { load } from "cheerio";

import { posting, siteDomain, type Posting, type Role } from "@outpost/contracts";

import { normalize } from "../domain/postingNormalization";
import { download } from "../utils/download";

export async function importPosting(url: string) {
  const page = await download(url, /^(text\/html|application\/xhtml\+xml)$/i);
  if (page) return extractPosting(page.url, page.body.toString());
}

export function extractPosting(
  url: string,
  html: string,
): (Posting & Pick<Role, "employerDomain">) | undefined {
  const $ = load(html);
  const canonical = $('link[rel="canonical"]').attr("href");
  if (canonical && URL.canParse(canonical, url)) {
    const target = new URL(canonical, url);
    if (
      target.origin === new URL(url).origin &&
      target.pathname !== "/" &&
      !target.username &&
      !target.password
    )
      url = target.href;
  }
  for (const script of $('script[type="application/ld+json"]').toArray()) {
    let data;
    try {
      data = JSON.parse($(script).text());
    } catch {
      continue;
    }
    for (const item of [data].flat().flatMap((entry) => entry?.["@graph"] ?? entry)) {
      if (![item?.["@type"]].flat().includes("JobPosting") || typeof item.description !== "string")
        continue;
      const [location] = [item.jobLocation].flat();
      const address = location?.address;
      const [employment] = [item.employmentType].flat();
      const parsed = posting.safeParse({
        url,
        title: item.title,
        company: item.hiringOrganization?.name,
        description: item.description,
      });
      const organization = item.hiringOrganization ?? {};
      const employerDomain = [organization.sameAs, organization.url]
        .flat()
        .map(siteDomain)
        .find(Boolean);
      if (parsed.success)
        return {
          ...normalize(parsed.data, {
            location:
              [address?.addressLocality, address?.addressRegion].filter(Boolean).join(", ") ||
              address?.addressCountry,
            workMode: item.jobLocationType === "TELECOMMUTE" ? "Remote" : undefined,
            employment,
            skills: item.skills,
          }),
          ...(employerDomain ? { employerDomain } : {}),
        };
    }
  }

  // Restrict the fallback to a single explicitly marked job, avoiding search and login pages.
  $("script,style,nav,noscript,header,footer,form,aside,template,iframe,button").remove();
  const onePosting = 1;
  const title = $("h1");
  const description = $(
    '.job-description, #job-description, [itemtype$="/JobPosting"] [itemprop="description"]',
  );
  if (title.length !== onePosting || description.length !== onePosting) return;
  description.find("p,li,br,div").after("\n");
  const parsed = posting.safeParse({
    url,
    title: title.text(),
    company:
      $('[itemprop="hiringOrganization"] [itemprop="name"],.company-name').first().text() ||
      $('meta[property="og:site_name"]').attr("content"),
    description: description.text(),
  });
  if (parsed.success) return normalize(parsed.data);
}
