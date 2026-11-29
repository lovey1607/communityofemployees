// POST /api/plan/[id]/publish — make the vote live. Needs an approved
// organiser, 2–5 shortlisted options and a closing time.
import { count, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { corporateProfiles, pollOptions, polls } from '@/lib/db/schema';
import { requireRole } from '@/lib/server/guards';
import { recordAudit } from '@/lib/server/audit';
import { assertSameOrigin, badRequest, clientIp, conflict, jsonOk, route } from '@/lib/server/http';
import { loadOwnedPoll } from '@/lib/server/polls';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export const POST = route(async (request: Request, ctx: Ctx) => {
  assertSameOrigin(request);
  const caller = await requireRole('corporate');
  const { id } = await ctx.params;
  const poll = await loadOwnedPoll(caller, id);
  if (poll.status !== 'draft') throw conflict('This vote is already live.');
  const [{ n }] = await db.select({ n: count() }).from(pollOptions).where(eq(pollOptions.pollId, poll.id));
  if (n < 2) throw badRequest('Shortlist at least 2 options first.');
  const [prof] = await db.select({ mobile: corporateProfiles.mobile }).from(corporateProfiles).where(eq(corporateProfiles.userId, caller.user.id)).limit(1);
  if (!prof?.mobile) throw badRequest('Add your name and WhatsApp number so COE can send you the final prices.');
  const closesAt = poll.closesAt && poll.closesAt.getTime() > Date.now() ? poll.closesAt : new Date(Date.now() + 48 * 3600_000);
  await db.update(polls).set({ status: 'live', publishedAt: new Date(), closesAt, updatedAt: new Date() }).where(eq(polls.id, poll.id));
  await recordAudit(caller, { action: 'poll.publish', entityType: 'poll', entityId: poll.id, ip: clientIp(request) });
  return jsonOk({ ok: true, slug: poll.slug, closesAt });
});
