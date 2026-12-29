import type { EmployerProfile } from "@outpost/contracts";
import { eq, employers, industries, employerIndustries } from "@outpost/database";

import type { Database } from "../utils/database";

type ProfileUpdate = {
  profile: EmployerProfile;
  domain?: string;
  logo?: { data: string; type: string };
  source: string;
  industries: string[];
  retrievedAt: string;
};

const first = 0;
// The live sample had five industries. Allow room for growth while bounding database writes.
const maxIndustries = 20;

export async function saveEmployerProfile(db: Database, id: string, update: ProfileUpdate) {
  const { profile, domain, logo, source, retrievedAt } = update;
  const updates = Object.fromEntries(
    Object.entries(profile).filter(([, value]) => value !== undefined),
  );

  await db.transaction(async (tx) => {
    const [current] = await tx.select().from(employers).where(eq(employers.id, id)).for("update");
    if (!current) return;
    await tx
      .update(employers)
      .set({
        profile: { ...current.profile, ...updates },
        domain: current.domain ?? domain,
        ...(logo ? { logo: logo.data, logoType: logo.type } : {}),
      })
      .where(eq(employers.id, id));
    for (const name of update.industries.slice(first, maxIndustries)) {
      const [industry] = await tx
        .insert(industries)
        .values({ name })
        .onConflictDoUpdate({ target: industries.name, set: { name } })
        .returning({ id: industries.id });
      const link = { source, retrievedAt: new Date(retrievedAt) };
      await tx
        .insert(employerIndustries)
        .values({ employerId: id, industryId: industry!.id, ...link })
        .onConflictDoUpdate({
          target: [employerIndustries.employerId, employerIndustries.industryId],
          set: link,
        });
    }
  });
}
