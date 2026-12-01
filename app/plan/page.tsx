'use client';
// app/plan/page.tsx — organiser home: verification status, start a new plan,
// and every plan with where it stands.

import { WhatsAppFab } from '@/components/WhatsAppFab';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/apiClient';
import { OCCASIONS } from '@/lib/data/planner-types';
import { TopBar, useOrganiser } from '@/components/plan/PlanUI';

interface Row { id: string; slug: string; title: string; status: string; brief: { occasion?: string; headcount?: number }; responses: number; expected: number; closesAt: string | null; createdAt: string }
const NEXT: Record<string, (r: Row) => [string, string]> = {
  draft: (r) => [`/plan/${r.id}/options`, 'Continue planning'],
  live: (r) => [`/plan/${r.id}/results`, 'See live votes'],
  closed: (r) => [`/plan/${r.id}/results`, 'See results'],
  handed_to_coe: (r) => [`/plan/${r.id}/results`, 'Final offers'],
};
const LABEL: Record<string, string> = { draft: 'Draft', live: 'Voting', closed: 'Closed', handed_to_coe: 'With COE' };

export default function PlanHome() {
  const { ready } = useOrganiser();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [approval, setApproval] = useState<string>('approved');
  useEffect(() => { if (ready) api.get<{ plans: Row[]; approval: string }>('/api/plan').then((d) => { setRows(d.plans); setApproval(d.approval); }).catch(() => setRows([])); }, [ready]);
  return (
    <>
      <TopBar />
      <WhatsAppFab text="Hi COE, I want to plan a team party. Can you help?" />
      <main className="pp-wrap" style={{ paddingBottom: 60 }}>
        <section className="pp-hero">
          <p className="pp-kicker">Team party planner</p>
          <h1>Shortlist → your team votes → final price for your top 2.</h1>
          <p>Your team will think you planned this for weeks.</p>
          <div className="pp-row" style={{ marginTop: 16 }}><Link className="pp-btn primary" href="/plan/new">Start a new plan →</Link></div>
        </section>
        {approval === 'pending' && <div className="pp-banner"><span>⏳</span><div><b>Verification usually takes a few hours.</b> Plan and compare now — sharing a vote link unlocks once COE approves your account.</div></div>}
        <h2 style={{ fontSize: 22, margin: '18px 0 10px' }}>Your plans</h2>
        {rows === null ? <p className="pp-muted">Loading…</p> : rows.length === 0 ? <p className="pp-muted">No plans yet. Start one — it takes about a minute.</p> : (
          <div className="pp-grid">
            {rows.map((r) => {
              const occ = OCCASIONS.find((o) => o.key === r.brief?.occasion);
              const [href, cta] = (NEXT[r.status] ?? NEXT.draft)(r);
              return (
                <article key={r.id} className="pp-card" style={{ display: 'grid', gap: 8 }}>
                  <div className="pp-row" style={{ justifyContent: 'space-between' }}><span className={`pp-badge ${r.status === 'live' ? 'live' : r.status === 'closed' ? 'closed' : ''}`}>{LABEL[r.status] ?? r.status}</span><span className="pp-small pp-muted">#{r.slug}</span></div>
                  <h3 style={{ fontSize: 18 }}>{occ?.emoji} {r.title || occ?.label || 'Team party'}</h3>
                  <p className="pp-small pp-muted" style={{ margin: 0 }}>{r.brief?.headcount ?? '?'} people · {r.responses}/{r.expected} voted</p>
                  <Link className="pp-btn ghost" href={href}>{cta}</Link>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </>
  );
}
