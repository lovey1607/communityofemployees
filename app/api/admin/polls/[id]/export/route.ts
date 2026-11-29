// GET /api/admin/polls/[id]/export — aggregates as CSV. No individual
// responses and no voter identifiers (only hashes exist anyway).
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { polls } from '@/lib/db/schema';
import { getSessionContext } from '@/lib/server/session';
import { forbidden, notFound, route } from '@/lib/server/http';
import { computeResults } from '@/lib/server/polls';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req: Request, ctx: Ctx) => {
  const s = await getSessionContext();
  const { id } = await ctx.params;
  const [poll] = await db.select().from(polls).where(eq(polls.id, id)).limit(1);
  if (!poll) throw notFound();
  if (!s || (s.user.role !== 'admin' && s.user.id !== poll.organiserUserId)) throw forbidden();
  const r = await computeResults(poll, s.user.role === 'admin' ? 'admin' : 'approved_organiser');
  const lines: string[][] = [['section', 'item', 'count'], ['total', 'responses', String(r.responses)], ['total', 'expected', String(r.expected)]];
  if (r.suppressed) lines.push(['note', 'fewer than 5 responses — breakdowns withheld', '']);
  if (r.attending) for (const [k, v] of Object.entries(r.attending)) lines.push(['attending', k, String(v)]);
  if (r.venues) for (const v of r.venues) { lines.push(['venue_favourite', v.label, String(v.favourites)]); lines.push(['venue_like', v.label, String(v.likes)]); }
  for (const [sec, m] of [['food', r.food], ['drinks', r.drinks], ['dress_code', r.dressCode], ['activities', r.activities]] as const) if (m) for (const [k, v] of Object.entries(m)) lines.push([sec, k, String(v)]);
  if (r.cab) for (const [k, v] of Object.entries(r.cab.byArea)) lines.push(['cab_drop_area', k, String(v)]);
  const csv = lines.map((l) => l.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="poll-${poll.slug}-aggregates.csv"` } });
});
