// GET /api/plan/[id] — everything the organiser screens need: brief,
//     recommendations (ranges only), shortlist, vote settings, progress and,
//     once COE has entered them, the final offers for the top 2.
// PUT /api/plan/[id] — update the brief, shortlist or vote settings while the
//     plan is still a draft.
import { isGuestDomain } from '@/lib/guest';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { corporateProfiles, pollOptions, polls } from '@/lib/db/schema';
import { newId } from '@/lib/server/crypto';
import { requireUser } from '@/lib/server/guards';
import { assertSameOrigin, badRequest, conflict, jsonOk, parseJson, route } from '@/lib/server/http';
import {
  briefOf, briefSchema, closeIfDue, computeResults, loadOwnedPoll, offersFor, optionsFor,
  questionsOf, questionsSchema, viewerFor, whatsappNumber,
} from '@/lib/server/polls';
import { getPackage, recommend } from '@/lib/data/packages';
import type { Brief } from '@/lib/data/planner-types';
import { env } from '@/lib/server/env';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req: Request, ctx: Ctx) => {
  const caller = await requireUser();
  const { id } = await ctx.params;
  const poll = await closeIfDue(await loadOwnedPoll(caller, id));
  const viewer = viewerFor(caller);
  const brief = briefOf(poll);
  const [options, results, offers] = await Promise.all([
    optionsFor(poll.id, viewer, brief),
    computeResults(poll, viewer),
    offersFor(poll.id, viewer),
  ]);
  return jsonOk({
    plan: {
      id: poll.id, slug: poll.slug, title: poll.title, status: poll.status, brief, votingMode: poll.votingMode,
      questions: questionsOf(poll), expectedHeadcount: poll.expectedHeadcount, closesAt: poll.closesAt,
      companyDomain: poll.companyDomain, publishedAt: poll.publishedAt, closedAt: poll.closedAt,
    },
    approval: caller.user.approvalStatus,
    contact: await contactFor(caller.user.id),
    recommendations: poll.status === 'draft' ? recommend(brief, viewer) : [],
    options, results, offers,
    voteUrl: `${env.appUrl}/v/${poll.slug}`,
    whatsapp: whatsappNumber(),
    // Company-email voting sends codes by email, so it needs a mail server.
    emailReady: !isGuestDomain(caller.user.emailDomain) && (Boolean(env.smtp.host) || !env.isProduction || process.env.PLANNER_DEV_OTP === '1'),
    guest: isGuestDomain(caller.user.emailDomain),
  });
});

const putSchema = z.object({
  brief: briefSchema.optional(),
  title: z.string().trim().max(80).optional(),
  options: z.array(z.string().max(60)).min(2).max(5).optional(),
  votingMode: z.enum(['open', 'company_email']).optional(),
  questions: questionsSchema.optional(),
  closesInHours: z.number().int().min(1).max(24 * 14).optional(),
  expectedHeadcount: z.number().int().min(1).max(1000).optional(),
  contact: z.object({
    name: z.string().trim().min(2, 'Add your name').max(80),
    mobile: z.string().trim().transform((v) => v.replace(/[\s-]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, '')).pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number')),
    company: z.string().trim().max(120).optional(),
    email: z.union([z.literal(''), z.string().trim().toLowerCase().email('Enter a valid email')]).optional(),
  }).optional(),
});

async function contactFor(userId: string) {
  const [p] = await db.select().from(corporateProfiles).where(eq(corporateProfiles.userId, userId)).limit(1);
  if (!p) return { name: '', mobile: '', company: '', email: '' };
  const email = isGuestDomain(p.email.split('@')[1]) ? '' : p.email;
  return { name: p.name === 'Guest organiser' ? '' : p.name, mobile: p.mobile, company: p.officeCompanyName, email };
}

export const PUT = route(async (request: Request, ctx: Ctx) => {
  assertSameOrigin(request);
  const caller = await requireUser();
  const { id } = await ctx.params;
  const poll = await loadOwnedPoll(caller, id);
  if (poll.status !== 'draft') throw conflict('This vote is already live — settings can no longer change.');
  const body = await parseJson(request, putSchema);
  const patch: Partial<typeof polls.$inferInsert> = { updatedAt: new Date() };
  if (body.brief) { patch.brief = body.brief as unknown as Record<string, unknown>; patch.expectedHeadcount = (body.brief as Brief).headcount; }
  if (body.title !== undefined) patch.title = body.title;
  if (body.votingMode) patch.votingMode = body.votingMode;
  if (body.questions) patch.questions = body.questions;
  if (body.expectedHeadcount) patch.expectedHeadcount = body.expectedHeadcount;
  if (body.contact) {
    const c = body.contact;
    const set: Partial<typeof corporateProfiles.$inferInsert> = { name: c.name, mobile: c.mobile, updatedAt: new Date() };
    if (c.company !== undefined) set.officeCompanyName = c.company;
    if (c.email) set.email = c.email;
    await db.update(corporateProfiles).set(set).where(eq(corporateProfiles.userId, caller.user.id));
  }
  if (body.closesInHours) patch.closesAt = new Date(Date.now() + body.closesInHours * 3600_000);
  await db.update(polls).set(patch).where(eq(polls.id, poll.id));
  if (body.options) {
    for (const pid of body.options) if (!getPackage(pid)) throw badRequest(`Unknown option ${pid}`);
    await db.delete(pollOptions).where(eq(pollOptions.pollId, poll.id));
    await db.insert(pollOptions).values(body.options.map((pid, i) => ({ id: newId('popt'), pollId: poll.id, packageId: pid, position: i })));
  }
  return jsonOk({ ok: true });
});
