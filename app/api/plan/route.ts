// GET  /api/plan — the organiser's plans (drafts, live votes, closed).
// POST /api/plan — start a plan from a brief. Pending (not-yet-approved)
//      organisers can do this and browse ranges; sharing a vote link needs
//      approval (see /api/plan/[id]/publish).
import { desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { pollResponses, polls } from '@/lib/db/schema';
import { newId } from '@/lib/server/crypto';
import { requireUser } from '@/lib/server/guards';
import { RATE_LIMITS, enforceRateLimit } from '@/lib/server/ratelimit';
import { assertSameOrigin, forbidden, jsonOk, parseJson, route } from '@/lib/server/http';
import { briefSchema, effectiveStatus, newSlug, viewerFor } from '@/lib/server/polls';
import { recommend } from '@/lib/data/packages';
import type { Brief } from '@/lib/data/planner-types';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const caller = await requireUser();
  const rows = await db
    .select({
      id: polls.id, slug: polls.slug, title: polls.title, status: polls.status, brief: polls.brief,
      closesAt: polls.closesAt, expected: polls.expectedHeadcount, createdAt: polls.createdAt,
      responses: sql<number>`(select count(*)::int from ${pollResponses} where ${pollResponses.pollId} = ${polls.id})`,
    })
    .from(polls)
    .where(eq(polls.organiserUserId, caller.user.id))
    .orderBy(desc(polls.createdAt))
    .limit(50);
  return jsonOk({
    approval: caller.user.approvalStatus,
    plans: rows.map((r) => ({ ...r, status: effectiveStatus({ status: r.status, closesAt: r.closesAt } as never) })),
  });
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const caller = await requireUser();
  if (caller.user.role !== 'corporate') throw forbidden('Plans are for company accounts.');
  await enforceRateLimit(RATE_LIMITS.pollCreate, caller.user.id);
  const { brief } = await parseJson(request, z.object({ brief: briefSchema }));
  const b = brief as Brief;
  const id = newId('poll');
  await db.insert(polls).values({
    id, slug: newSlug(), organiserUserId: caller.user.id, companyDomain: caller.user.emailDomain,
    title: b.title || '', brief: b as unknown as Record<string, unknown>, expectedHeadcount: b.headcount,
  });
  return jsonOk({ id, recommendations: recommend(b, viewerFor(caller)) }, { status: 201 });
});
