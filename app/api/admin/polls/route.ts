// GET /api/admin/polls — every team vote, newest first, with a "new lead"
// flag for closed polls COE hasn't opened yet. Aggregates only.
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { corporateProfiles, pollResponses, polls, users } from '@/lib/db/schema';
import { requireAdmin } from '@/lib/server/guards';
import { jsonOk, route } from '@/lib/server/http';
import { effectiveStatus } from '@/lib/server/polls';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  await requireAdmin();
  const rows = await db
    .select({
      id: polls.id, slug: polls.slug, title: polls.title, status: polls.status, closesAt: polls.closesAt, brief: polls.brief,
      expected: polls.expectedHeadcount, createdAt: polls.createdAt, leadSeenAt: polls.leadSeenAt, companyDomain: polls.companyDomain,
      organiserEmail: users.email, company: corporateProfiles.officeCompanyName,
      organiserName: corporateProfiles.name, organiserMobile: corporateProfiles.mobile,
      responses: sql<number>`(select count(*)::int from ${pollResponses} where ${pollResponses.pollId} = ${polls.id})`,
    })
    .from(polls)
    .leftJoin(users, eq(users.id, polls.organiserUserId))
    .leftJoin(corporateProfiles, eq(corporateProfiles.userId, polls.organiserUserId))
    .orderBy(desc(polls.createdAt))
    .limit(200);
  return jsonOk({
    polls: rows.map((r) => {
      const status = effectiveStatus({ status: r.status, closesAt: r.closesAt } as never);
      return { ...r, status, newLead: status === 'closed' && !r.leadSeenAt };
    }),
  });
});
