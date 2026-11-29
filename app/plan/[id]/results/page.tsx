'use client';
// app/plan/[id]/results/page.tsx — live aggregates while the vote runs;
// after it closes, COE's exact final offers for the top 2 and the WhatsApp
// handoff. Aggregates only — breakdowns appear from 5 responses.

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api, describeApiError } from '@/lib/apiClient';
import {
  ACTIVITIES, DRESS_CODES, DRINK_PREFS, FOOD_PREFS, MIN_BREAKDOWN, inr,
  type FinalOffer, type PollResults, type PublicOption,
} from '@/lib/data/planner-types';
import { Steps, TopBar, useOrganiser } from '@/components/plan/PlanUI';

interface Payload {
  plan: { status: string; slug: string; title: string; closesAt: string | null; expectedHeadcount: number };
  options: PublicOption[];
  results: PollResults;
  offers: FinalOffer[];
  voteUrl: string;
  whatsapp: string | null;
}

function Bars({ data, labels, alt }: { data: Record<string, number>; labels?: readonly { key: string; label: string; emoji: string }[]; alt?: boolean }) {
  const total = Object.values(data).reduce((a, b) => a + b, 0) || 1;
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return <p className="pp-small pp-muted">No answers yet.</p>;
  return (
    <div className="pp-bars">
      {entries.map(([k, v]) => {
        const l = labels?.find((x) => x.key === k);
        return (
          <div key={k} className={`pp-bar${alt ? ' alt' : ''}`}>
            <div className="l"><span>{l ? `${l.emoji} ${l.label}` : k}</span><span>{v} · {Math.round((v / total) * 100)}%</span></div>
            <div className="t"><b style={{ width: `${(v / total) * 100}%` }} /></div>
          </div>
        );
      })}
    </div>
  );
}

export default function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  const { ready } = useOrganiser();
  const [d, setD] = useState<Payload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);

  const load = useCallback(() => api.get<Payload>(`/api/plan/${id}`).then(setD).catch((e) => setErr(describeApiError(e))), [id]);
  useEffect(() => { if (ready) void load(); }, [ready, load]);
  useEffect(() => {
    if (!ready || d?.plan.status !== 'live') return;
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [ready, d?.plan.status, load]);

  async function closeNow() {
    if (!confirm('Close the vote now? Nobody else can vote after this.')) return;
    setClosing(true);
    try { await api.post(`/api/plan/${id}/close`); await load(); } catch (e) { setErr(describeApiError(e)); }
    setClosing(false);
  }

  const r = d?.results;
  const live = d?.plan.status === 'live';
  const pct = r && r.expected ? Math.min(100, Math.round((r.responses / r.expected) * 100)) : 0;
  const reminder = d ? `Quick reminder 🙏 ${r?.responses ?? 0} of ~${r?.expected ?? 0} have voted for the team party. 30 seconds, anonymous: ${d.voteUrl}` : '';
  const top2 = r?.venues?.slice(0, 2).map((v) => v.label) ?? [];
  const waText = d ? `Hi COE, poll #${d.plan.slug} — ${r?.responses ?? 0} votes, picks: ${d.offers.length ? d.offers.map((o) => `${o.label} (${o.packageName})`).join(' / ') : top2.join(' / ')}. Ready to book.` : '';

  return (
    <>
      <TopBar />
      <main className="pp-wrap" style={{ paddingBottom: 60 }}>
        <Steps id={id} at="results" live />
        <section className="pp-hero">
          <p className="pp-kicker">{live ? 'Live results' : 'Results'}</p>
          <h1>{d?.plan.title || 'Your team vote'}</h1>
          {d?.plan.closesAt && <p>{live ? 'Closes' : 'Closed'} {new Date(d.plan.closesAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>}
        </section>
        {err && <p role="alert" className="pp-banner" style={{ background: 'var(--status-danger-soft)' }}>{err}</p>}
        {r && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div className="pp-card" style={{ display: 'grid', gap: 10 }}>
              <div className="pp-row" style={{ justifyContent: 'space-between' }}>
                <div><div className="pp-stat">{r.responses}<span className="pp-muted" style={{ fontSize: 20 }}> / ~{r.expected}</span></div><span className="pp-small pp-muted">voted</span></div>
                {live && (
                  <div className="pp-row">
                    <a className="pp-btn wa" href={`https://wa.me/?text=${encodeURIComponent(reminder)}`} target="_blank" rel="noopener noreferrer">Send a reminder</a>
                    <Link className="pp-btn ghost" href={`/plan/${id}/share`}>Share kit</Link>
                    <button type="button" className="pp-btn dark" disabled={closing} onClick={closeNow}>Close now</button>
                  </div>
                )}
              </div>
              <div className="pp-bar"><div className="t"><b style={{ width: `${pct}%` }} /></div></div>
            </div>

            {r.suppressed ? (
              <div className="pp-banner info"><span>🔒</span><div>Breakdowns appear once at least {MIN_BREAKDOWN} people have voted ({r.responses ? 'fewer than 5 so far' : 'none yet'}). This keeps every answer anonymous.</div></div>
            ) : (
              <div className="pp-grid">
                {r.venues && <div className="pp-card" style={{ display: 'grid', gap: 10 }}><b>🏠 Venue ranking</b>
                  {r.venues.map((v, i) => <div key={v.packageId} className="pp-bar"><div className="l"><span>{i + 1}. {v.label}</span><span>{v.favourites} favourite · {v.likes} like</span></div><div className="t"><b style={{ width: `${(v.score / Math.max(1, r.venues![0].score)) * 100}%` }} /></div></div>)}
                </div>}
                {r.attending && <div className="pp-card" style={{ display: 'grid', gap: 10 }}><b>🙋 Coming?</b><Bars data={r.attending} labels={[{ key: 'yes', label: 'Yes', emoji: '✅' }, { key: 'maybe', label: 'Maybe', emoji: '🤔' }, { key: 'no', label: 'No', emoji: '❌' }]} alt /></div>}
                {r.food && <div className="pp-card" style={{ display: 'grid', gap: 10 }}><b>🍛 Food</b><Bars data={r.food} labels={FOOD_PREFS} /></div>}
                {r.drinks && <div className="pp-card" style={{ display: 'grid', gap: 10 }}><b>🍹 Drinks</b><Bars data={r.drinks} labels={DRINK_PREFS} /></div>}
                {r.activities && <div className="pp-card" style={{ display: 'grid', gap: 10 }}><b>🪩 Wanted</b><Bars data={r.activities} labels={ACTIVITIES} alt /></div>}
                {r.dressCode && <div className="pp-card" style={{ display: 'grid', gap: 10 }}><b>🥻 Dress code</b><Bars data={r.dressCode} labels={DRESS_CODES} /></div>}
                {r.cab && <div className="pp-card" style={{ display: 'grid', gap: 10 }}><b>🚕 Cabs home: {r.cab.needs}</b><Bars data={r.cab.byArea} alt /></div>}
              </div>
            )}

            {!live && (
              d!.offers.length ? (
                <section style={{ display: 'grid', gap: 12 }}>
                  <h2 style={{ fontSize: 24 }}>COE final offers for your top 2</h2>
                  <div className="pp-grid">
                    {d!.offers.map((o) => (
                      <div key={o.packageId} className="pp-offer">
                        <span className="pp-kicker">{o.packageName}</span>
                        <h3 style={{ fontSize: 20 }}>{o.label}</h3>
                        <div className="big">{inr(o.finalPricePerHead)}<span className="pp-small pp-muted">/head</span></div>
                        <p className="pp-small" style={{ margin: 0 }}>All-inclusive · GST included · service charge ₹0</p>
                        <ul className="pp-small" style={{ margin: 0, paddingLeft: 18 }}>{o.itemisation.map((it) => <li key={it.label}>{it.label}: {inr(it.amount)}</li>)}</ul>
                        <b>Total {inr(o.total)}</b>
                        <p className="pp-small pp-muted" style={{ margin: 0 }}>Valid till {o.validTill}</p>
                      </div>
                    ))}
                  </div>
                </section>
              ) : (
                <div className="pp-banner ok"><span>🧑‍🍳</span><div><b>COE is preparing final offers for your top 2.</b> You&apos;ll see the exact all-inclusive price here — usually lower than the listed packages.</div></div>
              )
            )}

            {!live && (
              <div className="pp-card" style={{ display: 'grid', gap: 10 }}>
                <b>Continue with COE on WhatsApp</b>
                <div className="pp-msg">{waText}</div>
                {d!.whatsapp ? (
                  <div className="pp-row">
                    <a className="pp-btn wa" href={`https://wa.me/${d!.whatsapp}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer">Chat with COE on WhatsApp</a>
                    <span className="pp-small">or save +{d!.whatsapp}</span>
                  </div>
                ) : <p className="pp-small pp-muted" style={{ margin: 0 }}><span className="pp-sample">Demo</span> WhatsApp number not configured on this server (COE_WHATSAPP_NUMBER).</p>}
                <a className="pp-small" href={`/api/admin/polls/${id}/export`}>Download totals (CSV)</a>
              </div>
            )}

            <section style={{ display: 'grid', gap: 10 }}>
              <p className="pp-kicker" style={{ margin: 0 }}>What happens next</p>
              <div className="pp-soon">
                {['💳 Token booking', '📋 RSVP & reminders', '🎟 QR check-in', '🚕 Safe ride home', '🎤 Add-ons (DJ, comic, cake)'].map((t) => <div key={t}>{t}<em>Coming soon</em></div>)}
              </div>
            </section>
          </div>
        )}
      </main>
    </>
  );
}
