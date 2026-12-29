import type { Role } from "@outpost/contracts";
import { eq, isNull, employers, opportunities, sql, and, arrayContains } from "@outpost/database";

import { companyName, alias, fits } from "../domain/employerIdentity";
import type { Database } from "../utils/database";

type Transaction = Pick<Database, "select" | "insert" | "update">;

const evidence = { id: employers.id, domain: employers.domain, identities: employers.identities };

// Identify an employer from a sourced domain, then a provider's own ID, then a name that fits
// exactly one employer. Posting URLs never identify an employer. `found` is an ID, undefined
// when a new employer is appropriate, or null when the evidence is ambiguous or conflicts.
// `decisive` means a recruiter flag, domain or ID settled it, so no earlier link can override it.
export async function findEmployer(tx: Transaction, role: Role) {
  if (role.viaRecruiter) return { found: null, decisive: true };
  const { employerDomain: domain, employerRef: ref } = role;
  const byDomain = domain
    ? await tx.select(evidence).from(employers).where(eq(employers.domain, domain))
    : [];
  const [byId] = ref
    ? await tx
        .select(evidence)
        .from(employers)
        .where(arrayContains(employers.identities, [alias(ref)]))
    : [];
  const [sameDomain, otherDomain] = byDomain;
  const decided = (found: string | null) => ({ found, decisive: true });
  if (otherDomain) return decided(null);
  if (sameDomain && byId && sameDomain.id !== byId.id) return decided(null);
  if (sameDomain) return decided(sameDomain.id);
  if (byId) return decided(fits(byId, role) ? byId.id : null);
  const named = await tx
    .select(evidence)
    .from(employers)
    .where(eq(employers.key, companyName(role.company)));
  const [match, other] = named.filter((employer) => fits(employer, role));
  return { found: other ? null : match?.id, decisive: false };
}

// A lookup already made for this role in the same transaction.
export type Lookup = Awaited<ReturnType<typeof findEmployer>>;

// Callers hold the identity lock, so a new employer cannot be created twice.
// A new employer starts neutral and never inherits another employer's choices.
export async function resolveEmployer(tx: Transaction, role: Role, lookup?: Lookup) {
  const { found } = lookup ?? (await findEmployer(tx, role));
  if (found === null) return null;
  return keepEvidence(tx, found ?? (await create(tx, role.company)), role);
}

// A role keeps its employer unless a domain or ID decides otherwise, or the employer's evidence
// no longer fits. This splits roles merged by name before identities were kept.
export async function relinkEmployer(
  tx: Transaction,
  known: string | null | undefined,
  role: Role,
  lookup?: Lookup,
) {
  const match = lookup ?? (await findEmployer(tx, role));
  if (match.decisive) return resolveEmployer(tx, role, match);
  const [employer] = known
    ? await tx.select(evidence).from(employers).where(eq(employers.id, known))
    : [];
  if (!employer || !fits(employer, role)) return resolveEmployer(tx, role, match);
  return keepEvidence(tx, employer.id, role);
}

// Keep a role's sourced domain and provider ID on its employer. A domain fills only an empty
// one, and an ID is kept unless it already names another employer.
async function keepEvidence(tx: Transaction, id: string, { employerDomain, employerRef }: Role) {
  if (employerDomain)
    await tx
      .update(employers)
      .set({ domain: employerDomain })
      .where(and(eq(employers.id, id), isNull(employers.domain)));
  if (employerRef) {
    const known = alias(employerRef);
    await tx
      .update(employers)
      .set({ identities: sql`array_append(${employers.identities}, ${known})` })
      .where(
        and(
          eq(employers.id, id),
          sql`not exists (select 1 from employers holder where ${known} = any(holder.identities))`,
        ),
      );
  }
  return id;
}

async function create(tx: Transaction, name: string) {
  const [row] = await tx
    .insert(employers)
    .values({ key: companyName(name), name })
    .returning({ id: employers.id });
  return row!.id;
}

// Roles stored before employers existed are linked at startup. Afterwards, a name
// exclusion that matches exactly one employer becomes that employer's exclusion.
export async function linkEmployers(db: Database) {
  await db.transaction(async (tx) => {
    const rows = await tx.select().from(opportunities).where(isNull(opportunities.employerId));
    for (const row of rows) {
      const employerId = await resolveEmployer(tx, row.role);
      if (employerId)
        await tx.update(opportunities).set({ employerId }).where(eq(opportunities.id, row.id));
    }
    const single = sql`(select key from employers group by key having count(*) = 1)`;
    await tx.execute(
      sql`update employers set preference = 'excluded' from excluded_companies where employers.key = excluded_companies.key and employers.key in ${single}`,
    );
    await tx.execute(
      sql`delete from excluded_companies where key in ${single} and key in (select key from employers where preference = 'excluded')`,
    );
  });
}
