// POST /api/plan/[id]/close — close the vote early. The aggregate results
// are snapshotted and COE is told there is a new lead.
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { polls } from '@/lib/db/schema';
import { requireUser } from '@/lib/server/guards';
import { recordAudit } from '@/lib/server/audit';
import { sendMail } from '@/lib/server/email';
import { env } from '@/lib/server/env';
import { assertSameOrigin, clientIp, conflict, jsonOk, route } from '@/lib/server/http';
import { computeResults, loadOwnedPoll } from '@/lib/server/polls';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export const POST = route(async (request: Request, ctx: Ctx) => {
  assertSameOrigin(request);
  const caller = await requireUser();
  const { id } = await ctx.params;
  const poll = await loadOwnedPoll(caller, id);
  if (poll.status !== 'live' && poll.status !== 'closed') throw conflict('Only a live vote can be closed.');
  const snapshot = await computeResults(poll, 'admin');
  await db.update(polls).set({ status: 'closed', closedAt: new Date(), closesAt: new Date(), resultsSnapshot: snapshot as unknown as Record<string, unknown>, updatedAt: new Date() }).where(eq(polls.id, poll.id));
  await recordAudit(caller, { action: 'poll.close', entityType: 'poll', entityId: poll.id, ip: clientIp(request) });
  const to = process.env.COE_LEADS_EMAIL;
  if (to) {
    await sendMail({
      to,
      subject: `New party lead: poll #${poll.slug} closed with ${snapshot.responses} votes`,
      text: `Poll #${poll.slug} (${poll.companyDomain}) closed with ${snapshot.responses} of ~${poll.expectedHeadcount} votes.\n\nOpen the admin console to prepare final offers for the top 2:\n${env.appUrl}/admin/polls`,
    });
  }
  return jsonOk({ ok: true, results: snapshot });
});
