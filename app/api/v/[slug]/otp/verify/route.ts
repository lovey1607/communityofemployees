// POST /api/v/[slug]/otp/verify — company-email voting, step 2: check the
// code and return a signed voter token keyed to the hashed address.
import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { emailOtps, polls } from '@/lib/db/schema';
import { safeEqual } from '@/lib/server/crypto';
import { RATE_LIMITS, enforceRateLimit } from '@/lib/server/ratelimit';
import { assertSameOrigin, badRequest, clientIp, jsonOk, notFound, parseJson, route } from '@/lib/server/http';
import { emailKey, hmac, signVoterToken } from '@/lib/server/polls';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ slug: string }> };

export const POST = route(async (request: Request, ctx: Ctx) => {
  assertSameOrigin(request);
  const { slug } = await ctx.params;
  const [poll] = await db.select().from(polls).where(eq(polls.slug, slug.toUpperCase())).limit(1);
  if (!poll || poll.status === 'draft') throw notFound('This vote link is not active.');
  const { email, code } = await parseJson(request, z.object({ email: z.string().trim().toLowerCase().email().max(200), code: z.string().regex(/^\d{6}$/) }));
  await enforceRateLimit(RATE_LIMITS.pollOtpIp, clientIp(request));
  const key = emailKey(poll.id, email);
  const [otp] = await db.select().from(emailOtps)
    .where(and(eq(emailOtps.pollId, poll.id), eq(emailOtps.emailHash, key), isNull(emailOtps.consumedAt)))
    .orderBy(desc(emailOtps.createdAt)).limit(1);
  if (!otp || otp.expiresAt.getTime() < Date.now() || otp.attempts >= 5) throw badRequest('That code has expired. Ask for a new one.');
  if (!safeEqual(otp.codeHash, hmac(`otp:${poll.id}:${key}:${code}`))) {
    await db.update(emailOtps).set({ attempts: otp.attempts + 1 }).where(eq(emailOtps.id, otp.id));
    throw badRequest('That code does not match. Check the latest email.');
  }
  await db.update(emailOtps).set({ consumedAt: new Date() }).where(eq(emailOtps.id, otp.id));
  return jsonOk({ voterToken: signVoterToken(poll.id, key, 'e') });
});
