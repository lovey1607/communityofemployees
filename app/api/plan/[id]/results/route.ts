// GET /api/plan/[id]/results — live aggregates for the organiser (and COE).
// Aggregates only; every breakdown is withheld below 5 responses.
import { requireUser } from '@/lib/server/guards';
import { jsonOk, route } from '@/lib/server/http';
import { closeIfDue, computeResults, loadOwnedPoll, viewerFor } from '@/lib/server/polls';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req: Request, ctx: Ctx) => {
  const caller = await requireUser();
  const { id } = await ctx.params;
  const poll = await closeIfDue(await loadOwnedPoll(caller, id));
  return jsonOk({ status: poll.status, closesAt: poll.closesAt, results: await computeResults(poll, viewerFor(caller)) });
});
