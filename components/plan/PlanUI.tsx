'use client';
// components/plan/PlanUI.tsx — shared pieces for the organiser screens:
// top bar, the 5-step progress bar, the organiser guard and option visuals.

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '@/store/useStore';
import type { PublicOption } from '@/lib/data/planner-types';

export function TopBar() {
  return (
    <header className="pp-top">
      <div className="pp-wrap">
        {/* Full page load, so the homepage always gets its own (current) styles. */}
        <a href="/" className="pp-brand"><b>COE</b> Party planner</a>
        <span className="sp" />
        <Link href="/plan" className="pp-link">My plans</Link>
      </div>
    </header>
  );
}

const STEPS = [
  { key: 'brief', label: 'Brief', href: (id: string) => `/plan/new?edit=${id}` },
  { key: 'options', label: 'Shortlist', href: (id: string) => `/plan/${id}/options` },
  { key: 'vote', label: 'Vote setup', href: (id: string) => `/plan/${id}/vote` },
  { key: 'share', label: 'Share', href: (id: string) => `/plan/${id}/share` },
  { key: 'results', label: 'Results', href: (id: string) => `/plan/${id}/results` },
] as const;
export type StepKey = (typeof STEPS)[number]['key'];

export function Steps({ id, at, live }: { id?: string; at: StepKey; live?: boolean }) {
  const idx = STEPS.findIndex((s) => s.key === at);
  return (
    <nav className="pp-steps" aria-label="Plan progress">
      {STEPS.map((s, i) => {
        const cls = i < idx ? 'done' : i === idx ? 'on' : '';
        const locked = !id || (live && i < 3) || (!live && i === 4);
        const inner = <><i>{i < idx ? '✓' : i + 1}</i>{s.label}</>;
        return id && !locked && i !== idx
          ? <Link key={s.key} href={s.href(id)} className={`pp-step ${cls}`}>{inner}</Link>
          : <span key={s.key} className={`pp-step ${cls}`} aria-current={i === idx ? 'step' : undefined}>{inner}</span>;
      })}
    </nav>
  );
}

/** Organiser pages: signed-in company accounts only. Pending accounts can plan, not share. */
export function useOrganiser() {
  const { currentUser, hydrated, openAuthModal, startGuest } = useStore();
  const router = useRouter();
  const tried = useRef(false);
  useEffect(() => {
    if (!hydrated) return;
    if (!currentUser) {
      // No signup wall: start a guest planning session on the first visit.
      if (tried.current) return;
      tried.current = true;
      void startGuest().then((ok) => { if (!ok) openAuthModal(); });
      return;
    }
    if (currentUser.role === 'vendor') router.replace('/vendor/dashboard');
  }, [hydrated, currentUser, openAuthModal, startGuest, router]);
  return { user: currentUser, ready: hydrated && !!currentUser && currentUser.role !== 'vendor' };
}

const COVERS: Record<string, [string, string, string]> = {
  mocktail: ['#ff8f5c', '#ff4f5e', '🍽️'],
  beer: ['#f5a623', '#d9661c', '🍺'],
  imfl: ['#7a5cff', '#b23a7a', '🥂'],
  premium: ['#1d1a17', '#7a3b2a', '🥃'],
  none: ['#5cd48f', '#1e9e5a', '🥗'],
};
export function coverFor(o: Pick<PublicOption, 'drinkTier' | 'vibeTags'>) {
  const [a, b, e] = COVERS[o.drinkTier] ?? COVERS.mocktail;
  const emo = o.vibeTags.some((t) => /brew|beer|tap/i.test(t)) ? '🍻' : o.vibeTags.some((t) => /club|late/i.test(t)) ? '🪩' : o.vibeTags.some((t) => /sport/i.test(t)) ? '🏏' : e;
  return { background: `linear-gradient(135deg, ${a}, ${b})`, emoji: emo };
}

export const TIER_LABEL: Record<string, string> = {
  none: 'No drinks', mocktail: 'Food + mocktails', beer: 'Beer package', imfl: 'Indian-made spirits', premium: 'Premium bar',
};

export function PriceNote() {
  return <p className="pp-small pp-muted" style={{ margin: 0 }}>Exact group price is shared for your top 2 picks — usually lower than listed packages.</p>;
}
