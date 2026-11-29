// GET  /api/v/[slug] — the public vote: shortlisted options as ranges, the
//      questions the organiser switched on, and progress ("41 of ~70").
//      With x-voter-token, also returns that voter's own earlier answers so
//      they can change them until the vote closes.
// POST /api/v/[slug] — submit or update one anonymous response.
import { and, count, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { pollOptions, pollResponses, polls, users } from '@/lib/db/schema';
import { newId } from '@/lib/server/crypto';
import { RATE_LIMITS, enforceRateLimit } from '@/lib/server/ratelimit';
import { assertSameOrigin, badRequest, clientIp, conflict, jsonOk, notFound, parseJson, route, unauthorized } from '@/lib/server/http';
import { briefOf, closeIfDue, optionsFor, questionsOf, readVoterToken, responseSchema } from '@/lib/server/polls';
import { OCCASIONS } from '@/lib/data/planner-types';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ slug: string }> };

async function loadLive(slug: string) {
  const [p] = await db.select().from(polls).where(eq(polls.slug, slug.toUpperCase())).limit(1);
  if (!p || p.status === 'draft') throw notFound('This vote link is not active.');
  return closeIfDue(p);
}

export const GET = route(async (request: Request, ctx: Ctx) => {
  const { slug } = await ctx.params;
  const poll = await loadLive(slug);
  await enforceRateLimit(RATE_LIMITS.publicRead, clientIp(request));
  const brief = briefOf(poll);
  const [[{ n }], options] = await Promise.all([
    db.select({ n: count() }).from(pollResponses).where(eq(pollResponses.pollId, poll.id)),
    // Voters see what an approved organiser sees, and only through this poll.
    optionsFor(poll.id, 'approved_organiser', brief),
  ]);
  let mine = null;
  const token = request.headers.get('x-voter-token');
  if (token) {
    const v = readVoterToken(poll.id, token);
    if (v) {
      const [r] = await db.select().from(pollResponses).where(and(eq(pollResponses.pollId, poll.id), eq(pollResponses.voterKeyHash, v.keyHash))).limit(1);
      if (r) mine = { attending: r.attending, liked: r.venueVotes?.liked ?? [], favourite: r.venueVotes?.favourite ?? null, food: r.foodPref, drinks: r.drinksPref, dressCode: r.dressCodeVote, activities: r.activityVotes, needsCab: r.needsCab, dropArea: r.dropArea };
    }
  }
  const occ = OCCASIONS.find((o) => o.key === brief.occasion);
  return jsonOk({
    poll: {
      slug: poll.slug, title: poll.title || occ?.label || 'Team party', occasion: occ ?? null, date: brief.date, timeWindow: brief.timeWindow,
      status: poll.status === 'live' ? 'live' : 'closed', closesAt: poll.closesAt, votingMode: poll.votingMode,
      companyDomain: poll.votingMode === 'company_email' ? poll.companyDomain : null, questions: questionsOf(poll),
      responses: n, expected: poll.expectedHeadcount,
    },
    options, mine,
  });
});

export const POST = route(async (request: Request, ctx: Ctx) => {
  assertSameOrigin(request);
  const { slug } = await ctx.params;
  const poll = await loadLive(slug);
  if (poll.status !== 'live') throw conflict('Voting has closed for this one.');
  const body = await parseJson(request, responseSchema);
  const voter = readVoterToken(poll.id, body.voterToken);
  if (!voter) throw unauthorized('Your voting link has expired — reload the page.');
  if (poll.votingMode === 'company_email' && voter.kind !== 'e') throw unauthorized('Confirm your work email first.');
  await enforceRateLimit(RATE_LIMITS.pollVoteIp, clientIp(request));
  await enforceRateLimit(RATE_LIMITS.pollVote, voter.keyHash.slice(0, 32));
  const q = questionsOf(poll);
  const allowed = new Set((await db.select({ id: pollOptions.packageId }).from(pollOptions).where(eq(pollOptions.pollId, poll.id))).map((r) => r.id));
  const liked = q.venue ? body.liked.filter((id) => allowed.has(id)) : [];
  const favourite = q.venue && body.favourite && allowed.has(body.favourite) ? body.favourite : null;
  if (q.venue && body.attending !== 'no' && !favourite && !liked.length) throw badRequest('Pick at least one venue you like.');
  const values = {
    attending: body.attending,
    venueVotes: { liked, favourite },
    foodPref: q.food ? body.food : null,
    drinksPref: q.drinks ? body.drinks : null,
    dressCodeVote: q.dressCode ? body.dressCode : null,
    activityVotes: q.activities ? body.activities.slice(0, 6) : [],
    needsCab: q.cab ? body.needsCab : false,
    dropArea: q.cab && body.needsCab ? body.dropArea : null,
    updatedAt: new Date(),
  };
  const [existing] = await db.select({ id: pollResponses.id }).from(pollResponses).where(and(eq(pollResponses.pollId, poll.id), eq(pollResponses.voterKeyHash, voter.keyHash))).limit(1);
  if (existing) await db.update(pollResponses).set(values).where(eq(pollResponses.id, existing.id));
  else await db.insert(pollResponses).values({ id: newId('pres'), pollId: poll.id, voterKeyHash: voter.keyHash, ...values });
  const [{ n }] = await db.select({ n: count() }).from(pollResponses).where(eq(pollResponses.pollId, poll.id));
  void users; // (no user data is touched by voting)
  return jsonOk({ ok: true, updated: Boolean(existing), responses: n, expected: poll.expectedHeadcount });
});
