'use client';
// app/plan/new/page.tsx — the brief, one question per screen. Prefilled from
// the landing-page sentence box (?q=) through lib/parseIntent. ?edit=<id>
// reopens an existing draft.

import { WhatsAppFab } from '@/components/WhatsAppFab';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, describeApiError } from '@/lib/apiClient';
import { parseIntent } from '@/lib/parseIntent';
import { HUBS, OCCASIONS, TIME_WINDOWS, inr, type Brief } from '@/lib/data/planner-types';
import { Steps, TopBar, useOrganiser } from '@/components/plan/PlanUI';
import { go } from '@/lib/whatsapp';

const DEFAULT: Brief = {
  title: '', occasion: 'team_dinner', headcount: 40, budgetMin: 1500, budgetMax: 3000, date: '',
  timeWindow: 'evening', hub: 'cyber_city', drinks: 'full_bar', food: 'mixed',
};

function prefill(q: string): Partial<Brief> {
  if (!q) return {};
  const out: Partial<Brief> = {};
  try {
    const p = parseIntent(q);
    if (p.headcount && p.headcount >= 5) out.headcount = Math.min(300, p.headcount);
    if (p.budgetPerPerson && p.budgetPerPerson >= 300) { out.budgetMin = Math.max(500, Math.round((p.budgetPerPerson * 0.7) / 100) * 100); out.budgetMax = Math.round((p.budgetPerPerson * 1.1) / 100) * 100; }
    if (p.date) out.date = p.date;
  } catch { /* the parser is best-effort */ }
  if (/diwali/i.test(q)) out.occasion = 'diwali';
  else if (/christmas|year.?end|new year/i.test(q)) out.occasion = 'year_end';
  else if (/farewell/i.test(q)) out.occasion = 'farewell';
  if (/lunch/i.test(q)) out.timeWindow = 'lunch';
  if (/no (alcohol|drinks)|dry/i.test(q)) out.drinks = 'none';
  if (/veg/i.test(q) && !/non.?veg/i.test(q)) out.food = 'mostly_veg';
  const hub = HUBS.find((h) => q.toLowerCase().includes(h.label.split(' ')[0].toLowerCase()));
  if (hub) out.hub = hub.key;
  return out;
}

function Wizard() {
  const router = useRouter();
  const sp = useSearchParams();
  const editId = sp.get('edit');
  const { ready, user } = useOrganiser();
  const [b, setB] = useState<Brief>(() => ({ ...DEFAULT, ...prefill(sp.get('q') ?? '') }));
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (patch: Partial<Brief>) => setB((x) => ({ ...x, ...patch }));

  useEffect(() => {
    if (!ready || !editId) return;
    api.get<{ plan: { brief: Brief; status: string } }>(`/api/plan/${editId}`).then((d) => {
      if (d.plan.status !== 'draft') router.replace(`/plan/${editId}/results`);
      else setB({ ...DEFAULT, ...d.plan.brief });
    }).catch(() => {});
  }, [ready, editId, router]);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const steps = [
    {
      q: 'What are we celebrating?',
      body: (
        <div className="pp-chips">
          {OCCASIONS.map((o) => (
            <button key={o.key} type="button" className="pp-chip big" aria-pressed={b.occasion === o.key} onClick={() => { set({ occasion: o.key }); setStep(1); }}>
              <span aria-hidden="true">{o.emoji}</span>{o.label}
            </button>
          ))}
        </div>
      ),
    },
    {
      q: 'Roughly how many people?',
      body: (
        <div className="pp-card" style={{ display: 'grid', gap: 12 }}>
          <div className="pp-big-num" aria-live="polite">{b.headcount}<span className="pp-small pp-muted" style={{ fontSize: 16, marginLeft: 8 }}>people</span></div>
          <input className="pp-range" type="range" min={10} max={200} step={5} value={b.headcount} onChange={(e) => set({ headcount: Number(e.target.value) })} aria-label="Headcount" />
          <div className="pp-chips">{[20, 40, 70, 100, 150].map((n) => <button key={n} type="button" className="pp-chip" aria-pressed={b.headcount === n} onClick={() => set({ headcount: n })}>{n}</button>)}</div>
        </div>
      ),
    },
    {
      q: 'Budget per head, all-in?',
      body: (
        <div className="pp-card" style={{ display: 'grid', gap: 12 }}>
          <div className="pp-big-num" style={{ fontSize: 40 }} aria-live="polite">{inr(b.budgetMin)}–{inr(b.budgetMax).replace('₹', '')}</div>
          <label className="pp-small pp-muted">From
            <input className="pp-range" type="range" min={800} max={8000} step={100} value={b.budgetMin} onChange={(e) => { const v = Number(e.target.value); set({ budgetMin: v, budgetMax: Math.max(v, b.budgetMax) }); }} aria-label="Budget from" />
          </label>
          <label className="pp-small pp-muted">Up to
            <input className="pp-range" type="range" min={800} max={10000} step={100} value={b.budgetMax} onChange={(e) => { const v = Number(e.target.value); set({ budgetMax: v, budgetMin: Math.min(v, b.budgetMin) }); }} aria-label="Budget up to" />
          </label>
          <div className="pp-chips">
            {[[1200, 2000, 'Food & soft drinks'], [2000, 3500, 'Beer & IMFL'], [3500, 6000, 'Premium bar']].map(([a, c, l]) => (
              <button key={String(l)} type="button" className="pp-chip" aria-pressed={b.budgetMin === a && b.budgetMax === c} onClick={() => set({ budgetMin: Number(a), budgetMax: Number(c) })}>{l} · {inr(Number(a))}–{Number(c).toLocaleString('en-IN')}</button>
            ))}
          </div>
          <p className="pp-small pp-muted" style={{ margin: 0 }}>Bhai, roughly kitna lagega? Total ≈ {inr(b.headcount * b.budgetMin)}–{inr(b.headcount * b.budgetMax).replace('₹', '')} for {b.headcount} people.</p>
        </div>
      ),
    },
    {
      q: 'When?',
      body: (
        <div style={{ display: 'grid', gap: 14 }}>
          <input className="pp-input" type="date" min={today} value={b.date} onChange={(e) => set({ date: e.target.value })} aria-label="Date (optional)" />
          <div className="pp-chips">
            {TIME_WINDOWS.map((t) => <button key={t.key} type="button" className="pp-chip big" aria-pressed={b.timeWindow === t.key} onClick={() => set({ timeWindow: t.key })}>{t.label} <small className="pp-muted">{t.hint}</small></button>)}
          </div>
          <p className="pp-small pp-muted" style={{ margin: 0 }}>Not sure of the date yet? Skip it — the team can vote first.</p>
        </div>
      ),
    },
    {
      q: 'Where is the office?',
      body: (
        <div className="pp-chips">
          {HUBS.map((h) => <button key={h.key} type="button" className="pp-chip big" aria-pressed={b.hub === h.key} onClick={() => { set({ hub: h.key }); setStep(5); }}>📍 {h.label}</button>)}
        </div>
      ),
    },
    {
      q: 'Quick vibe check',
      body: (
        <div style={{ display: 'grid', gap: 18 }}>
          <div>
            <p className="pp-kicker" style={{ margin: '0 0 8px' }}>Drinks</p>
            <div className="pp-chips">
              {([['none', '🧃', 'No alcohol'], ['beer_wine', '🍺', 'Beer & wine'], ['full_bar', '🥃', 'Full bar']] as const).map(([k, e, l]) => <button key={k} type="button" className="pp-chip big" aria-pressed={b.drinks === k} onClick={() => set({ drinks: k })}><span>{e}</span>{l}</button>)}
            </div>
          </div>
          <div>
            <p className="pp-kicker" style={{ margin: '0 0 8px' }}>Food</p>
            <div className="pp-chips">
              {([['mostly_veg', '🥗', 'Mostly veg'], ['mixed', '🍛', 'Mixed'], ['mostly_nonveg', '🍗', 'Mostly non-veg']] as const).map(([k, e, l]) => <button key={k} type="button" className="pp-chip big" aria-pressed={b.food === k} onClick={() => set({ food: k })}><span>{e}</span>{l}</button>)}
            </div>
          </div>
          <label className="pp-small pp-muted" style={{ display: 'grid', gap: 6 }}>Give it a name (optional)
            <input className="pp-input" maxLength={80} placeholder="e.g. Diwali bash — Platform team" value={b.title} onChange={(e) => set({ title: e.target.value })} />
          </label>
        </div>
      ),
    },
  ];

  async function finish() {
    setBusy(true); setErr(null);
    try {
      if (editId) { await api.put(`/api/plan/${editId}`, { brief: b, title: b.title }); go(`/plan/${editId}/options`); }
      else { const d = await api.post<{ id: string }>('/api/plan', { brief: b }); go(`/plan/${d.id}/options`); }
    } catch (e) { setErr(describeApiError(e)); setBusy(false); }
  }

  const last = step === steps.length - 1;
  return (
    <>
      <TopBar />
      <WhatsAppFab text="Hi COE, I want to plan a team party. Can you help?" />
      <main className="pp-wrap pp-narrow pp-wizard">
        <Steps id={editId ?? undefined} at="brief" />
        {user && user.role === 'corporate' && (user as { approvalStatus?: string }).approvalStatus === 'pending' && (
          <div className="pp-banner"><span>⏳</span><div><b>Verification usually takes a few hours.</b> You can plan and compare now; sharing the vote link unlocks once COE approves your account.</div></div>
        )}
        <div className="pp-progress" aria-hidden="true"><b style={{ width: `${((step + 1) / steps.length) * 100}%` }} /></div>
        <p className="pp-small pp-muted" style={{ margin: 0 }}>Question {step + 1} of {steps.length}</p>
        <h1 className="pp-q">{steps[step].q}</h1>
        {steps[step].body}
        {err && <p role="alert" className="pp-banner" style={{ background: 'var(--status-danger-soft)' }}>{err}</p>}
      </main>
      <div className="pp-dock">
        <div className="pp-wrap pp-narrow">
          {step > 0 && <button type="button" className="pp-btn ghost" onClick={() => setStep(step - 1)}>Back</button>}
          <span className="grow" />
          {last
            ? <button type="button" className="pp-btn primary" disabled={busy || !ready} onClick={finish}>{busy ? 'Finding venues…' : 'Show me 10 options →'}</button>
            : <button type="button" className="pp-btn primary" onClick={() => setStep(step + 1)}>Next →</button>}
        </div>
      </div>
    </>
  );
}

export default function NewPlanPage() {
  return <Suspense><Wizard /></Suspense>;
}
