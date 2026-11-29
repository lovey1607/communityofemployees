// GET   /api/admin/polls/[id] — brief, organiser, company, aggregates and
//       the shortlisted packages with their exact listed prices (admin only).
// PATCH /api/admin/polls/[id] — move the poll along (e.g. handed_to_coe).
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { corporateProfiles, polls, users } from '@/lib/db/schema';
import { requireAdmin } from '@/lib/server/guards';
import { recordAudit } from '@/lib/server/audit';
import { assertSameOrigin, clientIp, jsonOk, notFound, parseJson, route } from '@/lib/server/http';
import { briefOf, closeIfDue, computeResults, offersFor, questionsOf } from '@/lib/server/polls';
import { estimatedAllIn, getPackage } from '@/lib/data/packages';
import { pollOptions } from '@/lib/db/schema';
import { asc } from 'drizzle-orm';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req: Request, ctx: Ctx) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const [raw] = await db.select().from(polls).where(eq(polls.id, id)).limit(1);
  if (!raw) throw notFound();
  const poll = await closeIfDue(raw);
  if (poll.status === 'closed' && !poll.leadSeenAt) await db.update(polls).set({ leadSeenAt: new Date() }).where(eq(polls.id, poll.id));
  const [org] = await db.select({ email: users.email, approval: users.approvalStatus }).from(users).where(eq(users.id, poll.organiserUserId)).limit(1);
  const [prof] = await db.select().from(corporateProfiles).where(eq(corporateProfiles.userId, poll.organiserUserId)).limit(1);
  const opts = await db.select().from(pollOptions).where(eq(pollOptions.pollId, poll.id)).orderBy(asc(pollOptions.position));
  return jsonOk({
    poll: { id: poll.id, slug: poll.slug, title: poll.title, status: poll.status, brief: briefOf(poll), votingMode: poll.votingMode, questions: questionsOf(poll), closesAt: poll.closesAt, expectedHeadcount: poll.expectedHeadcount, companyDomain: poll.companyDomain },
    organiser: { email: org?.email, approval: org?.approval, name: prof?.name, company: prof?.officeCompanyName, mobile: prof?.mobile },
    options: opts.map((o) => {
      const p = getPackage(o.packageId);
      return p ? { packageId: p.id, venue: p.venue.displayName, area: p.venue.area, packageName: p.name, listedPrice: p.pricePerHead, taxesIncluded: p.taxesIncluded, estimatedAllIn: Math.round(estimatedAllIn(p)), minPax: p.minPax, reviewed: p.reviewed } : { packageId: o.packageId, venue: 'Unknown package' };
    }),
    results: await computeResults(poll, 'admin'),
    offers: await offersFor(poll.id, 'admin'),
  });
});

export const PATCH = route(async (request: Request, ctx: Ctx) => {
  assertSameOrigin(request);
  const admin = await requireAdmin();
  const { id } = await ctx.params;
  const { status } = await parseJson(request, z.object({ status: z.enum(['closed', 'handed_to_coe']) }));
  await db.update(polls).set({ status, updatedAt: new Date() }).where(eq(polls.id, id));
  await recordAudit(admin, { action: `poll.${status}`, entityType: 'poll', entityId: id, ip: clientIp(request) });
  return jsonOk({ ok: true });
});
