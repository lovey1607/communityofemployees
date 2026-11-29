// ============================================================
// lib/data/packages.ts — server-only access to venue packages.
//
// The JSON in data/packages/ is extracted from real venue menus and holds
// exact prices. This module is the only thing allowed to read it: pages and
// client components get PublicOption objects, which carry ranges only.
//
// A file is served only once a person has reviewed it (reviewed: true).
// Outside production, or with PLANNER_ALLOW_DRAFTS=1, unreviewed drafts are
// served too, clearly flagged, so the flow can be tested end to end.
// ============================================================

import 'server-only';
import bira from '@/data/packages/bira91-taproom-cyberhub.json';
import covah from '@/data/packages/covah.json';
import fc from '@/data/packages/fc-modern-indian-bistro.json';
import koca from '@/data/packages/koca-golf-course-road.json';
import manhattan from '@/data/packages/manhattan-brewery-golf-course-road.json';
import odd from '@/data/packages/one-door-down-sushant-lok.json';
import porche from '@/data/packages/porche-golf-course-road.json';
import soi7 from '@/data/packages/soi-7.json';
import striker from '@/data/packages/striker.json';
import { HUBS, type Brief, type DrinkTier, type NameVisibility, type PublicOption } from './planner-types';

interface RawPackage {
  id: string;
  name: string;
  pricePerHead: number;
  taxesIncluded: boolean;
  drinkTier: string;
  minPax: number | null;
  durationHrs: number;
  courses: { startersVeg: number; startersNonVeg: number; mainsVeg: number; mainsNonVeg: number; desserts: number };
  drinks: string[];
  inclusions: string[];
  notAvailableOn?: string[];
}
interface RawVenueFile {
  venue: {
    id: string;
    displayName: string;
    maskedLabel: string;
    nameVisibility: string;
    area: string;
    lat: number | null;
    lng: number | null;
    capacityMin: number | null;
    capacityMax: number | null;
    vibeTags: string[];
    cuisine: string[];
    rules?: string[];
    noiseCutoff?: string | null;
    identifyingTerms?: string[];
  };
  source: string;
  validTill: string;
  reviewed: boolean;
  reviewNotes: string[];
  menu: { startersVeg: string[]; startersNonVeg: string[]; mainsVeg: string[]; mainsNonVeg: string[]; sides: string[]; desserts: string[] };
  packages: RawPackage[];
}

const FILES = [bira, covah, fc, koca, manhattan, odd, porche, soi7, striker] as unknown as RawVenueFile[];

export interface ServerPackage extends RawPackage {
  venue: RawVenueFile['venue'] & { nameVisibility: NameVisibility };
  menu: RawVenueFile['menu'];
  validTill: string;
  reviewed: boolean;
}

function showDrafts(): boolean {
  return process.env.PLANNER_ALLOW_DRAFTS === '1' || process.env.NODE_ENV !== 'production';
}

export function allVenueFiles(): RawVenueFile[] {
  return FILES;
}

export function allPackages(): ServerPackage[] {
  const out: ServerPackage[] = [];
  for (const f of FILES) {
    if (!f.reviewed && !showDrafts()) continue;
    for (const p of f.packages) {
      out.push({ ...p, venue: f.venue as ServerPackage['venue'], menu: f.menu, validTill: f.validTill, reviewed: f.reviewed });
    }
  }
  return out;
}

export function getPackage(id: string): ServerPackage | null {
  return allPackages().find((p) => p.id === id) ?? null;
}

/** Estimated all-in per head: listed price plus ~18% where the menu says "+ taxes". */
export function estimatedAllIn(p: Pick<RawPackage, 'pricePerHead' | 'taxesIncluded'>): number {
  return p.taxesIncluded ? p.pricePerHead : p.pricePerHead * 1.18;
}

/** A deliberately rounded band so the exact quote can't be read back out of it. */
export function priceRangeFor(p: Pick<RawPackage, 'pricePerHead' | 'taxesIncluded'>): { min: number; max: number } {
  const all = estimatedAllIn(p);
  return { min: Math.floor((all * 0.94) / 50) * 50, max: Math.ceil((all * 1.06) / 50) * 50 };
}

function km(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371, dLat = ((bLat - aLat) * Math.PI) / 180, dLng = ((bLng - aLng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Who is looking decides whether a venue's real name may appear. */
export type Viewer = 'public' | 'approved_organiser' | 'admin';

export function labelFor(p: ServerPackage, viewer: Viewer): { label: string; named: boolean } {
  const v = p.venue.nameVisibility;
  if (viewer === 'admin') return { label: p.venue.displayName, named: true };
  if (v === 'public' && viewer !== 'public') return { label: p.venue.displayName, named: true };
  if (v === 'verified_only' && viewer === 'approved_organiser') return { label: p.venue.displayName, named: true };
  return { label: p.venue.maskedLabel, named: false };
}

const TIER_RANK: Record<DrinkTier, number> = { none: 0, mocktail: 0, beer: 1, imfl: 2, premium: 3 };

/** For a masked venue, strip anything that names it (house dishes, branded beers). */
function scrubber(p: ServerPackage, named: boolean) {
  const terms = named ? [] : [...(p.venue.identifyingTerms ?? []), p.venue.displayName].filter((t) => t && t.length >= 3);
  if (!terms.length) return (x: string) => x;
  const re = new RegExp(terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
  return (x: string) => x.replace(re, 'House').replace(/\bHouse\s+House\b/g, 'House').replace(/\s{2,}/g, ' ').trim();
}

export function toPublicOption(p: ServerPackage, viewer: Viewer, brief?: Partial<Brief>): PublicOption {
  const { label, named } = labelFor(p, viewer);
  const sc = scrubber(p, named);
  const scl = (l: string[]) => l.map(sc);
  const range = priceRangeFor(p);
  const hub = HUBS.find((h) => h.key === brief?.hub);
  const distanceKm = hub && p.venue.lat != null && p.venue.lng != null ? Math.round(km(hub.lat, hub.lng, p.venue.lat, p.venue.lng) * 10) / 10 : null;
  const slotNote = p.notAvailableOn?.length ? `Not available on ${p.notAvailableOn.join(' & ')}` : null;
  return {
    packageId: p.id,
    venueKey: p.venue.id.slice(0, 3) + String(p.venue.id.length),
    label,
    named,
    packageName: sc(p.name),
    area: p.venue.area,
    distanceKm,
    vibeTags: p.venue.vibeTags,
    cuisine: p.venue.cuisine,
    priceRange: range,
    allInclusiveNote: p.taxesIncluded ? 'Venue quotes this all-inclusive' : 'Estimate incl. taxes',
    fitsBudget: brief?.budgetMax != null ? range.min <= brief.budgetMax : true,
    drinkTier: p.drinkTier as DrinkTier,
    drinksSummary: scl(p.drinks.slice(0, 6)),
    courses: p.courses,
    menu: { startersVeg: scl(p.menu.startersVeg), startersNonVeg: scl(p.menu.startersNonVeg), mainsVeg: scl(p.menu.mainsVeg), mainsNonVeg: scl(p.menu.mainsNonVeg), desserts: scl(p.menu.desserts), sides: scl(p.menu.sides) },
    minPax: p.minPax ?? p.venue.capacityMin,
    durationHrs: p.durationHrs,
    inclusions: scl(p.inclusions),
    rules: scl(p.venue.rules ?? []),
    validTill: p.validTill,
    slotNote,
    draft: !p.reviewed,
  };
}

/** Rank packages for a brief. Scored on the server, mirroring lib/server/match.ts. */
export function recommend(brief: Brief, viewer: Viewer, limit = 10): PublicOption[] {
  const wantTier = brief.drinks === 'none' ? 0 : brief.drinks === 'beer_wine' ? 1 : 2.5;
  const scored = allPackages().map((p) => {
    const range = priceRangeFor(p);
    const mid = (range.min + range.max) / 2;
    const why: string[] = [];
    // budget (35)
    let budget = 0;
    if (mid >= brief.budgetMin && mid <= brief.budgetMax) { budget = 35; why.push('Fits your budget'); }
    else if (range.min <= brief.budgetMax) budget = 24;
    else budget = Math.max(0, 35 - ((mid - brief.budgetMax) / Math.max(brief.budgetMax, 1)) * 120);
    // drinks (20)
    const tier = TIER_RANK[p.drinkTier as DrinkTier] ?? 0;
    const drinks = Math.max(0, 20 - Math.abs(tier - wantTier) * 8);
    if (drinks >= 16) why.push(brief.drinks === 'none' ? 'Food & mocktails only' : 'Matches your drinks plan');
    // group size (15)
    const min = p.minPax ?? p.venue.capacityMin ?? 0;
    const size = brief.headcount >= min ? 15 : 0;
    if (min && brief.headcount < min) why.push(`Needs ${min}+ people`);
    // distance (15)
    const hub = HUBS.find((h) => h.key === brief.hub);
    let dist = 7;
    if (hub && p.venue.lat != null && p.venue.lng != null) {
      const d = km(hub.lat, hub.lng, p.venue.lat, p.venue.lng);
      dist = Math.max(0, 15 - d * 1.5);
      if (d < 4) why.push('Close to your office');
    }
    // food (10): more veg choice for veg-heavy teams, more non-veg for the rest
    const c = p.courses;
    const food = brief.food === 'mostly_veg' ? Math.min(10, (c.startersVeg + c.mainsVeg) * 1.6) : brief.food === 'mostly_nonveg' ? Math.min(10, (c.startersNonVeg + c.mainsNonVeg) * 1.6) : Math.min(10, (c.startersVeg + c.startersNonVeg) * 1.2);
    // slot (5)
    const day = brief.date ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(brief.date + 'T12:00:00').getDay()] : null;
    const slot = day && p.notAvailableOn?.includes(day) ? -40 : 5;
    const score = Math.round(budget + drinks + size + dist + food + slot);
    return { p, score, why: why.slice(0, 3) };
  });
  scored.sort((a, b) => b.score - a.score);
  // One package per venue first, then the next-best packages to fill the list.
  const seen = new Set<string>();
  const first: typeof scored = [], rest: typeof scored = [];
  for (const s of scored) (seen.has(s.p.venue.id) ? rest : (seen.add(s.p.venue.id), first)).push(s);
  return [...first, ...rest].slice(0, limit).map((s) => ({ ...toPublicOption(s.p, viewer, brief), score: s.score, why: s.why }));
}
