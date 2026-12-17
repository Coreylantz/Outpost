import { expect, it } from "vitest";
import { extractPosting, isPublicAddress } from "./import";

it.each([
  "127.0.0.1",
  "169.254.169.254",
  "10.0.0.1",
  "192.168.0.1",
  "::1",
  "::ffff:127.0.0.1",
  "fc00::1",
  "fe80::1",
  "64:ff9b::a00:1",
])("blocks %s", (address) => {
  expect(isPublicAddress(address)).toBe(false);
});

it("extracts a nested job snapshot as plain text despite unrelated malformed metadata", () => {
  const url = "https://example.org/jobs";
  const html = `<script type="application/ld+json">{bad}</script>
 <script type="application/ld+json">{"@graph":[{"@type":"JobPosting","title":"Developer","hiringOrganization":{"name":"Example"},"description":"<p>Build</p><p>apps &amp; tools</p>"}]}</script>`;
  expect(extractPosting(url, html)).toEqual({
    url,
    title: "Developer",
    company: "Example",
    description: "Build\napps & tools",
  });
});
