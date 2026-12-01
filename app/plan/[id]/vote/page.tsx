'use client';
// app/plan/[id]/vote/page.tsx — set up the team vote: how people vote, which
// questions, when it closes. Publishing needs an approved account.

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api, describeApiError } from '@/lib/apiClient';
import { go } from '@/lib/whatsapp';
import { WhatsAppFab } from '@/components/WhatsAppFab';
import { DEFAULT_QUESTIONS, rangeLabel, type PollQuestions, type PublicOption } from '@/lib/data/planner-types';
import { Steps, TopBar, useOrganiser } from '@/components/plan/PlanUI';

interface Payload {
  plan: { status: string; votingMode: 'open' | 'company_email'; questions: PollQuestions; expectedHeadcount: number; companyDomain: string; brief: { headcount: number } };
  approval: string;
  options: PublicOption[];
  emailReady: boolean;
  guest?: boolean;
  contact: { name: string; mobile: string; company: string; email: string };
}

const Q_LABELS: [keyof PollQuestions, string, string, boolean][] = [
  ['venue', '🏠 Which venue?', 'Swipe through your shortlist', true],
  ['attending', '🙋 Are you coming?', 'Yes / maybe / no — gives you a real headcount', false],
  ['food', '🍛 Food preference', 'Veg, non-veg, Jain, vegan, egg', false],
  ['drinks', '🍹 Drinks preference', 'None, mocktails, beer, spirits', false],
  ['activities', '🪩 What would make it fun?', 'DJ, comic, quiz, karaoke…', false],
  ['dressCode', '🥻 Dress code', 'Ethnic, all black, retro, none', false],
  ['cab', '🚕 Need a cab home?', 'Drop area only — for planning rides', false],
];
const CLOSES = [[24, '24 hours'], [48, '48 hours'], [72, '3 days'], [168, '1 week']] as const;

export default function VoteSetupPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { ready } = useOrganiser();
  const [d, setD] = useState<Payload | null>(null);
  const [mode, setMode] = useState<'open' | 'company_email'>('company_email');
  const [q, setQ] = useState<PollQuestions>(DEFAULT_QUESTIONS);
  const [hours, setHours] = useState(48);
  const [expected, setExpected] = useState(40);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [c, setC] = useState({ name: '', mobile: '', company: '', email: '' });

  useEffect(() => {
    if (!ready) return;
    api.get<Payload>(`/api/plan/${id}`).then((x) => {
      if (x.plan.status !== 'draft') { router.replace(`/plan/${id}/share`); return; }
      if (x.options.length < 2) { router.replace(`/plan/${id}/options`); return; }
      setD(x); setMode(x.emailReady ? x.plan.votingMode : 'open'); setQ(x.plan.questions); setExpected(x.plan.expectedHeadcount || x.plan.brief.headcount); if (x.contact) setC(x.contact);
    }).catch((e) => setErr(describeApiError(e)));
  }, [ready, id, router]);

  async function publish() {
    if (c.name.trim().length < 2 || c.mobile.replace(/\D/g, '').length < 10) { setErr('Add your name and WhatsApp number — COE sends the final prices there.'); return; }
    setBusy(true); setErr(null);
    try {
      await api.put(`/api/plan/${id}`, { votingMode: mode, questions: q, closesInHours: hours, expectedHeadcount: expected, contact: c });
      await api.post(`/api/plan/${id}/publish`);
      go(`/plan/${id}/share`);
    } catch (e) { setErr(describeApiError(e)); setBusy(false); }
  }
  const pending = d && d.approval !== 'approved';

  return (
    <>
      <TopBar />
      <main className="pp-wrap pp-narrow" style={{ paddingBottom: 130 }}>
        <Steps id={id} at="vote" />
        <section className="pp-hero">
          <p className="pp-kicker">Step 3 · Vote setup</p>
          <h1>How should the team vote?</h1>
          <p>Anonymous either way — no names, ever. Only you and COE see the totals.</p>
        </section>
        <div className="pp-set">
          <div className="pp-mode" role="group" aria-label="Voting mode">
            <button type="button" aria-pressed={mode === 'company_email'} disabled={d ? !d.emailReady : false} onClick={() => setMode('company_email')} title={d && !d.emailReady ? 'Needs the COE mail server — coming soon' : undefined}>
              <b>🔒 Company email</b><span className="pp-small pp-muted">One vote per colleague. They confirm a 6-digit code sent to their @{d?.plan.companyDomain ?? 'company'} address. The address is never stored.</span>
              {d && !d.emailReady && <span className="pp-sample" style={{ marginTop: 6 }}>Available once COE email is switched on</span>}
            </button>
            <button type="button" aria-pressed={mode === 'open'} onClick={() => setMode('open')}>
              <b>⚡ Open link / QR</b><span className="pp-small pp-muted">Fastest. Anyone with the link votes once per phone. Best for a QR on the office wall.</span>
            </button>
          </div>

          <p className="pp-kicker" style={{ margin: '8px 0 0' }}>Questions (all optional for you to switch off)</p>
          {Q_LABELS.map(([k, label, hint, locked]) => (
            <label key={k} className="pp-toggle">
              <span><b>{label}</b><br /><span className="pp-small pp-muted">{hint}</span></span>
              <input type="checkbox" checked={q[k]} disabled={locked} onChange={(e) => setQ({ ...q, [k]: e.target.checked })} />
            </label>
          ))}

          <div className="pp-card" style={{ display: 'grid', gap: 12 }}>
            <b>Voting closes in</b>
            <div className="pp-chips">{CLOSES.map(([h, l]) => <button key={h} type="button" className="pp-chip" aria-pressed={hours === h} onClick={() => setHours(h)}>{l}</button>)}</div>
            <label className="pp-small" style={{ display: 'grid', gap: 6 }}><b>About how many will vote?</b>
              <input className="pp-input" type="number" min={1} max={1000} value={expected} onChange={(e) => setExpected(Number(e.target.value) || 1)} />
            </label>
          </div>

          <div className="pp-card">
            <p className="pp-kicker" style={{ margin: 0 }}>What your team will see</p>
            <ol className="pp-small" style={{ margin: '8px 0 0', paddingLeft: 18, display: 'grid', gap: 4 }}>
              {mode === 'company_email' && <li>Enter work email → type the 6-digit code</li>}
              <li>Swipe {d?.options.length ?? 3} venue cards, pick a favourite</li>
              {Q_LABELS.filter(([k]) => k !== 'venue' && q[k]).map(([k, l]) => <li key={k}>{l.replace(/^\S+\s/, '')}</li>)}
              <li>Done — about 30 seconds</li>
            </ol>
            <ul className="pp-small pp-muted" style={{ margin: '10px 0 0', paddingLeft: 18 }}>
              {d?.options.map((o) => <li key={o.packageId}>{o.label} — {rangeLabel(o.priceRange)}</li>)}
            </ul>
          </div>
          <div className="pp-card" style={{ display: 'grid', gap: 10 }}>
            <b>Your details</b>
            <span className="pp-small pp-muted" style={{ marginTop: -6 }}>Only COE sees these — to send you the final prices for your top 2. Your team never sees them.</span>
            <input className="pp-input" aria-label="Your name" placeholder="Your name" autoComplete="name" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
            <input className="pp-input" aria-label="WhatsApp number" placeholder="WhatsApp number (10 digits)" inputMode="tel" autoComplete="tel" value={c.mobile} onChange={(e) => setC({ ...c, mobile: e.target.value })} />
            <input className="pp-input" aria-label="Company" placeholder="Company (optional)" autoComplete="organization" value={c.company} onChange={(e) => setC({ ...c, company: e.target.value })} />
            {d?.guest && <input className="pp-input" aria-label="Work email" type="email" placeholder="Work email (optional)" autoComplete="email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} />}
          </div>
          {pending && <div className="pp-banner"><span>⏳</span><div><b>Waiting for COE to verify your account.</b> You can save these settings; the vote link goes live once you&apos;re approved (usually a few hours).</div></div>}
          {err && <p role="alert" className="pp-banner" style={{ background: 'var(--status-danger-soft)' }}>{err}</p>}
        </div>
      </main>
      <WhatsAppFab compact text={`Hi COE, I'm setting up a team vote for our party. Can you help?`} />
      <div className="pp-dock">
        <div className="pp-wrap pp-narrow">
          <button type="button" className="pp-btn ghost" onClick={() => go(`/plan/${id}/options`)}>Back</button>
          <span className="grow" />
          {pending
            ? <button type="button" className="pp-btn dark" disabled={busy} onClick={async () => { setBusy(true); try { await api.put(`/api/plan/${id}`, { votingMode: mode, questions: q, closesInHours: hours, expectedHeadcount: expected }); setErr('Saved. We will email you when you are verified.'); } catch (e) { setErr(describeApiError(e)); } setBusy(false); }}>Save settings</button>
            : <button type="button" className="pp-btn primary" disabled={busy || !d} onClick={publish}>{busy ? 'Going live…' : 'Start the vote →'}</button>}
        </div>
      </div>
    </>
  );
}
