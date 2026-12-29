import { type Role, type EmployerRef } from "@outpost/contracts";

export function companyName(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/^careers\.([\w-]+)\.(com|ca)$/, "$1")
    .replace(/\s+/g, " ")
    .replace(/,?\s+(inc|llc|ltd|corp|corporation)\.?$/, "")
    .trim();
}

export const alias = ({ provider, id }: EmployerRef) => provider + ":" + id;

export function parseAlias(value: string) {
  const [provider = "", ...rest] = value.split(":");
  return { provider, id: rest.join(":") };
}

type Evidence = { domain: string | null; identities: string[] };
// Whether an employer's sourced evidence fits a role's. Differing domains, or a different ID
// from the same provider without a matching domain, mean different employers.
export function fits(employer: Evidence, role: Role) {
  const { employerDomain: domain, employerRef: ref } = role;
  if (domain && employer.domain && employer.domain !== domain) return false;
  if (!ref || employer.identities.includes(alias(ref))) return true;
  if (domain && employer.domain === domain) return true;
  return !employer.identities.some((known) => parseAlias(known).provider === ref.provider);
}
