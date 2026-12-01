'use client';
// app/plan/[id]/options/page.tsx — 10 ranked options with price ranges,
// a neutral side-by-side comparison, and the shortlist tray (2–5, default 3).

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api, describeApiError } from '@/lib/apiClient';
import { go } from '@/lib/whatsapp';
import { WhatsAppFab } from '@/components/WhatsAppFab';
import { rangeLabel, type Brief, type PublicOption } from '@/lib/data/planner-types';
import { PriceNote, Steps, TIER_LABEL, TopBar, coverFor, useOrganiser } from '@/components/plan/PlanUI';

interface PlanPayload {
  plan: { id: string; slug?: string; status: string; brief: Brief; title: string };
  recommendations: PublicOption[];
  options: PublicOption[];
}
type SortKey = 'match' | 'price_low' | 'price_high' | 'distance';

export default function OptionsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { ready } = useOrganiser();
  const [data, setData] = useState<PlanPayload | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const [sort, setSort] = useState<SortKey>('match');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready) return;
    api.get<PlanPayload>(`/api/plan/${id}`).then((d) => {
      if (d.plan.status !== 'draft') { router.replace(`/plan/${id}/results`); return; }
      setData(d);
      setPicked(d.options.length ? d.options.map((o) => o.packageId) : []);
    }).catch((e) => setErr(describeApiError(e)));
  }, [ready, id, router]);

  const list = useMemo(() => {
    const l = [...(data?.recommendations ?? [])];
    if (sort === 'price_low') l.sort((a, b) => a.priceRange.min - b.priceRange.min);
    if (sort === 'price_high') l.sort((a, b) => b.priceRange.min - a.priceRange.min);
    if (sort === 'distance') l.sort((a, b) => (a.distanceKm ?? 99) - (b.distanceKm ?? 99));
    return l;
  }, [data, sort]);

  const toggle = (pid: string) => setPicked((p) => (p.includes(pid) ? p.filter((x) => x !== pid) : p.length >= 5 ? p : [...p, pid]));
  const chosen = list.filter((o) => picked.includes(o.packageId));

  async function next() {
    setBusy(true); setErr(null);
    try { await api.put(`/api/plan/${id}`, { options: picked }); go(`/plan/${id}/vote`); }
    catch (e) { setErr(describeApiError(e)); setBusy(false); }
    // Never leave the button stuck if the next page is slow to open.
    setTimeout(() => setBusy(false), 8000);
  }

  const b = data?.plan.brief;
  const waText = `Hi COE, I'm planning a team party${b ? ` — ${b.headcount} people, ₹${b.budgetMin}–${b.budgetMax}/head` : ''}. Shortlist: ${chosen.length ? chosen.map((o) => o.label).join(' / ') : 'not yet'}. Can you help? (plan ${data?.plan.slug ?? ''})`;
  return (
    <>
      <TopBar />
      <main className="pp-wrap" style={{ paddingBottom: 140 }}>
        <Steps id={id} at="options" />
        <section className="pp-hero">
          <p className="pp-kicker">Step 2 · Shortlist</p>
          <h1>{list.length || 10} options for {b?.headcount ?? '…'} people</h1>
          <p>Tap the ones you like (pick 3 — your team votes on these). Prices are ranges per head; the exact group price comes for your top 2.</p>
        </section>
        {data?.recommendations.some((o) => o.draft) && (
          <div className="pp-banner info"><span>🧪</span><div><b>Preview data.</b> These packages come from real venue menus but haven&apos;t been reviewed by COE yet. Venue names stay hidden until each venue agrees.</div></div>
        )}
        <div className="pp-row" style={{ justifyContent: 'space-between', margin: '6px 0 14px' }}>
          <PriceNote />
          <label className="pp-small pp-row">Sort
            <select className="pp-input" style={{ minHeight: 40, width: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              <option value="match">Best match for your brief</option>
              <option value="price_low">Price: low to high</option>
              <option value="price_high">Price: high to low</option>
              <option value="distance">Distance from office</option>
            </select>
          </label>
        </div>
        {err && <p role="alert" className="pp-banner" style={{ background: 'var(--status-danger-soft)' }}>{err}</p>}
        {!data && !err && <p className="pp-muted">Finding venues near you…</p>}

        {compare && chosen.length >= 2 ? (
          <Compare options={chosen} onClose={() => setCompare(false)} />
        ) : (
          <div className="pp-grid">
            {list.map((o) => {
              const c = coverFor(o);
              const isPicked = picked.includes(o.packageId);
              return (
                <article key={o.packageId} className={`pp-opt${isPicked ? ' picked' : ''}`}>
                  <div className="pp-cover" style={{ background: c.background }}>
                    <span className="emo" aria-hidden="true">{c.emoji}</span>
                    <span className="tag">{o.area}{o.distanceKm != null ? ` · ${o.distanceKm} km` : ''}</span>
                  </div>
                  <div className="body">
                    <div className="pp-row" style={{ justifyContent: 'space-between' }}>
                      {o.fitsBudget ? <span className="pp-fit">Fits your budget ✓</span> : <span className="pp-small pp-muted">Above budget</span>}
                      {o.draft && <span className="pp-sample">Preview</span>}
                    </div>
                    <h3>{o.label}</h3>
                    <p className="pp-small pp-muted" style={{ margin: 0 }}>{o.packageName} · {TIER_LABEL[o.drinkTier]}</p>
                    <div className="pp-price">{rangeLabel(o.priceRange)}<small>{o.allInclusiveNote}</small></div>
                    <div className="pp-facts">
                      <span>🍢 {o.courses.startersVeg}+{o.courses.startersNonVeg} starters</span>
                      <span>🍛 {o.courses.mainsVeg}+{o.courses.mainsNonVeg} mains</span>
                      <span>⏱ {o.durationHrs} hrs</span>
                      {o.minPax ? <span>👥 {o.minPax}+ guests</span> : null}
                      {o.vibeTags.slice(0, 2).map((t) => <span key={t}>{t}</span>)}
                    </div>
                    {o.slotNote && <p className="pp-small" style={{ margin: 0, color: 'var(--status-warning)' }}>🗓 {o.slotNote}</p>}
                    {open === o.packageId && <Details o={o} />}
                  </div>
                  <div className="foot">
                    <button type="button" className={`pp-btn ${isPicked ? 'dark' : 'primary'}`} style={{ flex: 1 }} aria-pressed={isPicked} onClick={() => toggle(o.packageId)} disabled={!isPicked && picked.length >= 5}>
                      {isPicked ? '✓ Shortlisted' : '+ Shortlist'}
                    </button>
                    <button type="button" className="pp-btn ghost" aria-expanded={open === o.packageId} onClick={() => setOpen(open === o.packageId ? null : o.packageId)}>{open === o.packageId ? 'Less' : 'Menu'}</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
      <WhatsAppFab compact text={waText} />
      <div className="pp-dock">
        {err && <div className="pp-wrap"><p role="alert" className="pp-banner" style={{ background: 'var(--status-danger-soft)', margin: '0 0 8px', width: '100%' }}>{err}</p></div>}
        <div className="pp-wrap">
          <div className="grow">
            <div className="pp-small" style={{ fontWeight: 700 }}>{picked.length} shortlisted <span className="pp-muted" style={{ fontWeight: 500 }}>· pick 2–5</span></div>
            <div className="pp-tray">{chosen.map((o) => <span key={o.packageId}>{o.label.split('·')[0].trim()}</span>)}</div>
          </div>
          {picked.length >= 2 && <button type="button" className="pp-btn ghost" onClick={() => setCompare(!compare)}>{compare ? 'Cards' : 'Compare'}</button>}
          <button type="button" className="pp-btn primary" disabled={picked.length < 2 || busy} onClick={next}>{busy ? 'Opening…' : `Send top ${picked.length || 3} to the team →`}</button>
        </div>
      </div>
    </>
  );
}

function Details({ o }: { o: PublicOption }) {
  const m = o.menu;
  const sec = (t: string, items: string[]) => items.length ? <div><b className="pp-small">{t}</b><p className="pp-small pp-muted" style={{ margin: '2px 0 0' }}>{items.join(' · ')}</p></div> : null;
  return (
    <div style={{ display: 'grid', gap: 8, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
      {sec('Veg starters (choose from)', m.startersVeg)}
      {sec('Non-veg starters', m.startersNonVeg)}
      {sec('Veg mains', m.mainsVeg)}
      {sec('Non-veg mains', m.mainsNonVeg)}
      {sec('Desserts', m.desserts)}
      {sec('Drinks', o.drinksSummary)}
      {o.rules.length > 0 && sec('Good to know', o.rules)}
      <p className="pp-small pp-muted" style={{ margin: 0 }}>Valid till {o.validTill}</p>
    </div>
  );
}

function Compare({ options, onClose }: { options: PublicOption[]; onClose: () => void }) {
  const rows: [string, (o: PublicOption) => React.ReactNode][] = [
    ['Price range', (o) => <b>{rangeLabel(o.priceRange)}</b>],
    ['Package', (o) => `${o.packageName} · ${TIER_LABEL[o.drinkTier]}`],
    ['Where', (o) => `${o.area}${o.distanceKm != null ? ` · ${o.distanceKm} km` : ''}`],
    ['Starters', (o) => `${o.courses.startersVeg} veg + ${o.courses.startersNonVeg} non-veg`],
    ['Mains', (o) => `${o.courses.mainsVeg} veg + ${o.courses.mainsNonVeg} non-veg`],
    ['Desserts', (o) => String(o.courses.desserts || '—')],
    ['Menu', (o) => <details><summary>See dishes</summary><ul>{[...o.menu.startersVeg.slice(0, 5), ...o.menu.startersNonVeg.slice(0, 5), ...o.menu.mainsVeg.slice(0, 4), ...o.menu.mainsNonVeg.slice(0, 4)].map((d) => <li key={d}>{d}</li>)}</ul></details>],
    ['Drinks', (o) => <ul>{o.drinksSummary.map((d) => <li key={d}>{d}</li>)}</ul>],
    ['Group size', (o) => (o.minPax ? `${o.minPax}+ guests` : 'Ask COE')],
    ['Duration', (o) => `${o.durationHrs} hours`],
    ['Vibe', (o) => o.vibeTags.join(', ')],
    ['Good to know', (o) => (o.rules.length ? <ul>{o.rules.map((r) => <li key={r}>{r}</li>)}</ul> : '—')],
    ['Valid till', (o) => o.validTill],
  ];
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="pp-row" style={{ justifyContent: 'space-between' }}>
        <h2 style={{ fontSize: 22 }}>Side by side</h2>
        <button type="button" className="pp-btn ghost" onClick={onClose}>Back to cards</button>
      </div>
      <div className="pp-compare">
        <table>
          <thead><tr><th scope="col">&nbsp;</th>{options.map((o) => <td key={o.packageId}><b>{o.label}</b></td>)}</tr></thead>
          <tbody>{rows.map(([label, cell]) => <tr key={label}><th scope="row">{label}</th>{options.map((o) => <td key={o.packageId}>{cell(o)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}
