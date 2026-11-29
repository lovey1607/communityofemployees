// POST /api/v/[slug]/device — open (link / QR) voting: hand this device a
// signed random token. One response per token; nothing about the person.
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { polls } from '@/lib/db/schema';
import { generateToken } from '@/lib/server/crypto';
import { RATE_LIMITS, enforceRateLimit } from '@/lib/server/ratelimit';
import { assertSameOrigin, clientIp, forbidden, jsonOk, notFound, route } from '@/lib/server/http';
import { signVoterToken } from '@/lib/server/polls';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ slug: string }> };

export const POST = route(async (request: Request, ctx: Ctx) => {
  assertSameOrigin(request);
  const { slug } = await ctx.params;
  const [p] = await db.select().from(polls).where(eq(polls.slug, slug.toUpperCase())).limit(1);
  if (!p || p.status === 'draft') throw notFound('This vote link is not active.');
  if (p.votingMode !== 'open') throw forbidden('This vote needs your work email.');
  await enforceRateLimit(RATE_LIMITS.pollVoteIp, clientIp(request));
  return jsonOk({ voterToken: signVoterToken(p.id, generateToken(18), 'd') });
});
