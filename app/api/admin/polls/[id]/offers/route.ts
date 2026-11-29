// POST /api/admin/polls/[id]/offers — COE enters the exact, all-inclusive
// final offers for the top 2 (GST included, ₹0 service charge, itemised,
// with validity). These are the first exact prices the organiser ever sees.
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { pollOffers, pollOptions, polls } from '@/lib/db/schema';
import { newId } from '@/lib/server/crypto';
import { requireAdmin } from '@/lib/server/guards';
import { recordAudit } from '@/lib/server/audit';
import { assertSameOrigin, badRequest, clientIp, conflict, jsonOk, notFound, parseJson, route } from '@/lib/server/http';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

const offerSchema = z.object({
  packageId: z.string().max(60),
  finalPricePerHead: z.number().int().min(100).max(50000),
  headcount: z.number().int().min(1).max(2000),
  itemisation: z.array(z.object({ label: z.string().trim().min(1).max(80), amount: z.number().int().min(0).max(10_000_000) })).max(15).default([]),
  validTill: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const POST = route(async (request: Request, ctx: Ctx) => {
  assertSameOrigin(request);
  const admin = await requireAdmin();
  const { id } = await ctx.params;
  const [poll] = await db.select().from(polls).where(eq(polls.id, id)).limit(1);
  if (!poll) throw notFound();
  if (poll.status === 'draft' || poll.status === 'live') throw conflict('Final offers go in after the vote closes.');
  const { offers } = await parseJson(request, z.object({ offers: z.array(offerSchema).min(1).max(2) }));
  for (const o of offers) {
    const [opt] = await db.select().from(pollOptions).where(and(eq(pollOptions.pollId, id), eq(pollOptions.packageId, o.packageId))).limit(1);
    if (!opt) throw badRequest(`${o.packageId} is not one of this poll's options.`);
  }
  await db.delete(pollOffers).where(eq(pollOffers.pollId, id));
  await db.insert(pollOffers).values(offers.map((o) => ({
    id: newId('poff'), pollId: id, packageId: o.packageId, finalPricePerHead: o.finalPricePerHead,
    total: o.finalPricePerHead * o.headcount,
    itemisation: o.itemisation.length ? o.itemisation : [{ label: `${o.headcount} guests × ₹${o.finalPricePerHead} (GST incl., ₹0 service charge)`, amount: o.finalPricePerHead * o.headcount }],
    validTill: o.validTill, enteredByAdminId: admin.user.id,
  })));
  await recordAudit(admin, { action: 'poll.offers', entityType: 'poll', entityId: id, ip: clientIp(request) });
  return jsonOk({ ok: true });
});
