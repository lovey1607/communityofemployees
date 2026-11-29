// POST /api/v/[slug]/otp — company-email voting, step 1: send a 6-digit code
// to a work address on the organiser's company domain. Only a salted hash of
// the address is kept (to allow one vote per person); the address itself is
// used once to send the mail and then forgotten.
import { randomInt } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { emailOtps, polls } from '@/lib/db/schema';
import { newId } from '@/lib/server/crypto';
import { sendMail } from '@/lib/server/email';
import { env } from '@/lib/server/env';
import { RATE_LIMITS, enforceRateLimit } from '@/lib/server/ratelimit';
import { assertSameOrigin, badRequest, clientIp, conflict, jsonOk, notFound, parseJson, route } from '@/lib/server/http';
import { closeIfDue, emailKey, hmac } from '@/lib/server/polls';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ slug: string }> };

export const POST = route(async (request: Request, ctx: Ctx) => {
  assertSameOrigin(request);
  const { slug } = await ctx.params;
  const [raw] = await db.select().from(polls).where(eq(polls.slug, slug.toUpperCase())).limit(1);
  if (!raw || raw.status === 'draft') throw notFound('This vote link is not active.');
  const poll = await closeIfDue(raw);
  if (poll.status !== 'live') throw conflict('Voting has closed for this one.');
  const { email } = await parseJson(request, z.object({ email: z.string().trim().toLowerCase().email().max(200) }));
  if (email.split('@')[1] !== poll.companyDomain) throw badRequest(`Use your @${poll.companyDomain} email address.`);
  const key = emailKey(poll.id, email);
  await enforceRateLimit(RATE_LIMITS.pollOtpIp, clientIp(request));
  await enforceRateLimit(RATE_LIMITS.pollOtp, key.slice(0, 32));
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await db.insert(emailOtps).values({ id: newId('otp'), emailHash: key, pollId: poll.id, codeHash: hmac(`otp:${poll.id}:${key}:${code}`), expiresAt: new Date(Date.now() + 15 * 60_000) });
  await sendMail({
    to: email,
    subject: `${code} is your code to vote on the team party`,
    text: `Your code: ${code}\n\nIt expires in 15 minutes. Your vote is anonymous — your name and email are not stored or shown to anyone.`,
  });
  // Local development without SMTP prints the mail; hand the code back too so the flow can be tested.
  const devCode = (!env.isProduction || process.env.PLANNER_DEV_OTP === '1') && !env.smtp.host ? code : undefined;
  return jsonOk({ sent: true, devCode });
});
