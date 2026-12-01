// ============================================================
// lib/server/polls.ts — Team Party Planner server helpers: input schemas,
// ownership checks, voter identity and the aggregate-only results.
//
// Privacy rules enforced here (see docs/party-planner.md):
//   · voters never give a name; a voter is a keyed hash of a device token or
//     of their work email — the address itself is never stored;
//   · results are aggregates; every breakdown is withheld under 5 answers;
//   · exact prices never leave the server before COE enters final offers.
// ============================================================

import 'server-only';
import { createHmac, randomInt } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { pollOffers, pollOptions, pollResponses, polls, type PollRow } from '@/lib/db/schema';
import { env } from './env';
import { safeEqual } from './crypto';
import { forbidden, notFound } from './http';
import type { Caller } from './guards';
import { getPackage, labelFor, toPublicOption, type Viewer } from '@/lib/data/packages';
import {
  DEFAULT_QUESTIONS, HUBS, MIN_BREAKDOWN, OCCASIONS,
  type Brief, type FinalOffer, type PollQuestions, type PollResults, type PublicOption,
} from '@/lib/data/planner-types';

// ─── schemas ───
export const briefSchema = z.object({
  title: z.string().trim().max(80).default(''),
  occasion: z.enum(OCCASIONS.map((o) => o.key) as [string, ...string[]]),
  headcount: z.number().int().min(5).max(500),
  budgetMin: z.number().int().min(300).max(20000),
  budgetMax: z.number().int().min(300).max(25000),
  date: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).default(''),
  timeWindow: z.enum(['lunch', 'evening', 'late']),
  hub: z.enum(HUBS.map((h) => h.key) as [string, ...string[]]),
  drinks: z.enum(['none', 'beer_wine', 'full_bar']),
  food: z.enum(['mostly_veg', 'mixed', 'mostly_nonveg']),
}).refine((b) => b.budgetMax >= b.budgetMin, { message: 'Budget max must be at least the min', path: ['budgetMax'] });

export const questionsSchema = z.object({
  venue: z.boolean(), attending: z.boolean(), food: z.boolean(), drinks: z.boolean(),
  dressCode: z.boolean(), activities: z.boolean(), cab: z.boolean(),
});

export const responseSchema = z.object({
  voterToken: z.string().min(16).max(400),
  attending: z.enum(['yes', 'no', 'maybe']),
  liked: z.array(z.string().max(60)).max(10).default([]),
  favourite: z.string().max(60).nullable().default(null),
  food: z.string().max(20).nullable().default(null),
  drinks: z.string().max(20).nullable().default(null),
  dressCode: z.string().max(20).nullable().default(null),
  activities: z.array(z.string().max(20)).max(10).default([]),
  needsCab: z.boolean().default(false),
  dropArea: z.string().trim().max(40).nullable().default(null),
});

// ─── helpers ───
export function newSlug(): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += abc[randomInt(abc.length)];
  return s;
}

export function hmac(value: string): string {
  return createHmac('sha256', env.authSecret).update(value).digest('hex');
}

/** One-vote-per-person key for a work email, salted per poll. The address is never stored. */
export function emailKey(pollId: string, email: string): string {
  return hmac(`poll-email:${pollId}:${email.trim().toLowerCase()}`);
}

/** Signed voter token: either a random device token (open mode) or a verified email key. */
export function signVoterToken(pollId: string, key: string, kind: 'd' | 'e'): string {
  const body = `${kind}.${pollId}.${key}`;
  return `${body}.${hmac(`voter:${body}`).slice(0, 32)}`;
}
export function readVoterToken(pollId: string, token: string): { kind: 'd' | 'e'; keyHash: string } | null {
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const [kind, pid, key, sig] = parts;
  if ((kind !== 'd' && kind !== 'e') || pid !== pollId) return null;
  if (!safeEqual(sig, hmac(`voter:${kind}.${pid}.${key}`).slice(0, 32))) return null;
  return { kind, keyHash: kind === 'e' ? key : hmac(`poll-device:${pollId}:${key}`) };
}

export function questionsOf(p: PollRow): PollQuestions {
  return { ...DEFAULT_QUESTIONS, ...(p.questions as Partial<PollQuestions>) };
}
export function briefOf(p: PollRow): Brief {
  return p.brief as unknown as Brief;
}

export async function loadOwnedPoll(caller: Caller, id: string): Promise<PollRow> {
  const [p] = await db.select().from(polls).where(eq(polls.id, id)).limit(1);
  if (!p) throw notFound('No plan with that id.');
  if (p.organiserUserId !== caller.user.id && caller.user.role !== 'admin') throw forbidden();
  return p;
}

export function viewerFor(caller: Caller | null): Viewer {
  if (!caller) return 'public';
  if (caller.user.role === 'admin') return 'admin';
  return caller.user.approvalStatus === 'approved' ? 'approved_organiser' : 'public';
}

export async function optionsFor(pollId: string, viewer: Viewer, brief?: Brief): Promise<PublicOption[]> {
  const rows = await db.select().from(pollOptions).where(eq(pollOptions.pollId, pollId)).orderBy(asc(pollOptions.position));
  const out: PublicOption[] = [];
  for (const r of rows) {
    const p = getPackage(r.packageId);
    if (p) out.push(toPublicOption(p, viewer, brief));
  }
  return out;
}

/** Status the poll should be in right now (a live poll past its close time is closed). */
export function effectiveStatus(p: PollRow): PollRow['status'] {
  if (p.status === 'live' && p.closesAt && p.closesAt.getTime() <= Date.now()) return 'closed';
  return p.status;
}

export async function closeIfDue(p: PollRow): Promise<PollRow> {
  if (p.status === 'live' && effectiveStatus(p) === 'closed') {
    const [u] = await db.update(polls).set({ status: 'closed', closedAt: p.closesAt ?? new Date(), updatedAt: new Date() })
      .where(and(eq(polls.id, p.id), eq(polls.status, 'live'))).returning();
    return u ?? { ...p, status: 'closed' };
  }
  return p;
}

const tally = (vals: (string | null | undefined)[]) => {
  const m: Record<string, number> = {};
  for (const v of vals) if (v) m[v] = (m[v] ?? 0) + 1;
  return m;
};

export async function computeResults(p: PollRow, viewer: Viewer): Promise<PollResults> {
  const rows = await db.select().from(pollResponses).where(eq(pollResponses.pollId, p.id));
  const n = rows.length;
  const suppressed = n < MIN_BREAKDOWN;
  const base: PollResults = {
    responses: n, expected: p.expectedHeadcount, suppressed,
    attending: null, venues: null, food: null, drinks: null, dressCode: null, activities: null, cab: null,
  };
  if (suppressed) return base;
  const q = questionsOf(p);
  const opts = await db.select().from(pollOptions).where(eq(pollOptions.pollId, p.id)).orderBy(asc(pollOptions.position));
  const venues = opts.map((o) => {
    const pkg = getPackage(o.packageId);
    const likes = rows.filter((r) => r.venueVotes?.liked?.includes(o.packageId)).length;
    const favourites = rows.filter((r) => r.venueVotes?.favourite === o.packageId).length;
    return { packageId: o.packageId, label: pkg ? labelFor(pkg, viewer).label : 'Option', likes, favourites, score: favourites * 2 + likes };
  }).sort((a, b) => b.score - a.score);
  const att = tally(rows.map((r) => r.attending));
  const cabRows = rows.filter((r) => r.needsCab);
  return {
    ...base,
    attending: q.attending ? { yes: att.yes ?? 0, maybe: att.maybe ?? 0, no: att.no ?? 0 } : null,
    venues: q.venue ? venues : null,
    food: q.food ? tally(rows.map((r) => r.foodPref)) : null,
    drinks: q.drinks ? tally(rows.map((r) => r.drinksPref)) : null,
    dressCode: q.dressCode ? tally(rows.map((r) => r.dressCodeVote)) : null,
    activities: q.activities ? tally(rows.flatMap((r) => r.activityVotes ?? [])) : null,
    cab: q.cab ? { needs: cabRows.length, byArea: tally(cabRows.map((r) => r.dropArea || 'Not given')) } : null,
  };
}

export async function offersFor(pollId: string, viewer: Viewer): Promise<FinalOffer[]> {
  const rows = await db.select().from(pollOffers).where(eq(pollOffers.pollId, pollId)).orderBy(asc(pollOffers.createdAt));
  return rows.map((o) => {
    const pkg = getPackage(o.packageId);
    return {
      packageId: o.packageId,
      label: pkg ? labelFor(pkg, viewer === 'public' ? 'approved_organiser' : viewer).label : 'Option',
      packageName: pkg?.name ?? '',
      finalPricePerHead: o.finalPricePerHead,
      total: o.total,
      itemisation: o.itemisation,
      validTill: o.validTill,
    };
  });
}

export function whatsappNumber(): string | null {
  const n = (process.env.COE_WHATSAPP_NUMBER || '918287773077').replace(/\D/g, '');
  return n.length >= 10 ? n : null;
}
