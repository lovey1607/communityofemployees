'use client';
// app/admin/polls/[id]/page.tsx — one poll for COE: brief, organiser,
// aggregates, the shortlisted packages with their listed prices, and the
// form for the exact final offers on the top 2.

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api, describeApiError } from '@/lib/apiClient';
import { inr, type FinalOffer, type PollResults } from '@/lib/data/planner-types';
import '@/components/plan/plan.css';

interface Opt { packageId: string; venue: string; area?: string; packageName?: string; listedPrice?: number; taxesIncluded?: boolean; estimatedAllIn?: number; minPax?: number | null; reviewed?: boolean }
interface Payload {
  poll: { id: string; slug: string; title: string; status: string; brief: Record<string, unknown>; votingMode: string; closesAt: string | null; expectedHeadcount: number; companyDomain: string };
  organiser: { email?: string; name?: string; company?: string; mobile?: string; approval?: string };
  options: Opt[]; results: PollResults; offers: FinalOffer[];
}
interface Draft { packageId: string; price: string; headcount: string; validTill: string }

export default function AdminPoll() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Payload | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => api.get<Payload>(`/api/admin/polls/${id}`).then((x) => {
    setD(x);
    const top = (x.results.venues?.slice(0, 2).map((v) => v.packageId) ?? x.options.slice(0, 2).map((o) => o.packageId));
    const head = String((x.results.attending?.yes ?? 0) + (x.results.attending?.maybe ?? 0) || x.poll.expectedHeadcount);
    const valid = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    setDrafts(x.offers.length ? x.offers.map((o) => ({ packageId: o.packageId, price: String(o.finalPricePerHead), headcount: String(Math.round(o.total / o.finalPricePerHead)), validTill: o.validTill })) : top.map((p) => ({ packageId: p, price: '', headcount: head, validTill: valid })));
  }).catch((e) => setMsg(describeApiError(e))), [id]);
  useEffect(() => { void load(); }, [load]);

  async function saveOffers() {
    setMsg(null);
    try {
      await api.post(`/api/admin/polls/${id}/offers`, { offers: drafts.filter((x) => x.price).map((x) => ({ packageId: x.packageId, finalPricePerHead: Number(x.price), headcount: Number(x.headcount), validTill: x.validTill, itemisation: [] })) });
      await api.patch(`/api/admin/polls/${id}`, { status: 'handed_to_coe' });
      setMsg('Offers published to the organiser.'); await load();
    } catch (e) { setMsg(describeApiError(e)); }
  }
  if (!d) return <div className="pp"><main className="pp-wrap" style={{ padding: 20 }}>{msg ?? 'Loading…'}</main></div>;
  const r = d.results;
  return (
    <div className="pp" style={{ minHeight: 'auto' }}>
      <main className="pp-wrap" style={{ padding: '20px 16px 60px', display: 'grid', gap: 14 }}>
        <div><p className="pp-kicker">Poll #{d.poll.slug} · {d.poll.status}</p><h1 style={{ fontSize: 28 }}>{d.poll.title || 'Team party'}</h1></div>
        <div className="pp-grid">
          <div className="pp-card"><b>Organiser</b><p className="pp-small" style={{ margin: '6px 0 0' }}>{d.organiser.name} · {d.organiser.company}<br />{d.organiser.email} · {d.organiser.mobile}<br />Account: {d.organiser.approval} · voting: {d.poll.votingMode}</p></div>
          <div className="pp-card"><b>Brief</b><pre className="pp-small" style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{JSON.stringify(d.poll.brief, null, 1)}</pre></div>
          <div className="pp-card"><b>Votes: {r.responses}/{r.expected}</b>
            {r.suppressed ? <p className="pp-small pp-muted">Fewer than 5 — breakdowns withheld.</p> : (
              <ul className="pp-small" style={{ paddingLeft: 18 }}>
                {r.venues?.map((v) => <li key={v.packageId}>{v.label}: {v.favourites} fav · {v.likes} like</li>)}
                {r.attending && <li>Coming: {r.attending.yes} yes · {r.attending.maybe} maybe · {r.attending.no} no</li>}
              </ul>
            )}
            <a className="pp-small" href={`/api/admin/polls/${id}/export`}>Export CSV</a>
          </div>
        </div>
        <div className="pp-card" style={{ display: 'grid', gap: 10 }}>
          <b>Shortlisted packages (listed prices — admin only)</b>
          <table className="pp-table"><thead><tr><th>Venue</th><th>Package</th><th>Listed</th><th>Est. all-in</th><th>Min</th></tr></thead>
            <tbody>{d.options.map((o) => <tr key={o.packageId}><td>{o.venue}<br /><span className="pp-small pp-muted">{o.area}</span></td><td>{o.packageName}{o.reviewed === false && <> <span className="pp-sample">unreviewed</span></>}</td><td>{o.listedPrice ? inr(o.listedPrice) : '—'}{o.taxesIncluded ? ' (all-in)' : ' + tax'}</td><td>{o.estimatedAllIn ? inr(o.estimatedAllIn) : '—'}</td><td>{o.minPax ?? '—'}</td></tr>)}</tbody>
          </table>
        </div>
        <div className="pp-card" style={{ display: 'grid', gap: 12 }}>
          <b>Final offers for the top 2</b>
          <p className="pp-small pp-muted" style={{ margin: 0 }}>Exact, all-inclusive per head (GST included, ₹0 service charge). These are the first exact prices the organiser sees.</p>
          {drafts.map((x, i) => {
            const o = d.options.find((y) => y.packageId === x.packageId);
            const upd = (p: Partial<Draft>) => setDrafts(drafts.map((y, j) => (j === i ? { ...y, ...p } : y)));
            return (
              <div key={i} className="pp-row" style={{ alignItems: 'end' }}>
                <label className="pp-small" style={{ display: 'grid', gap: 4, flex: 2, minWidth: 200 }}>Option
                  <select className="pp-input" value={x.packageId} onChange={(e) => upd({ packageId: e.target.value })}>{d.options.map((y) => <option key={y.packageId} value={y.packageId}>{y.venue} — {y.packageName}</option>)}</select>
                </label>
                <label className="pp-small" style={{ display: 'grid', gap: 4, flex: 1 }}>₹ / head<input className="pp-input" inputMode="numeric" value={x.price} placeholder={o?.estimatedAllIn ? String(o.estimatedAllIn) : ''} onChange={(e) => upd({ price: e.target.value.replace(/\D/g, '') })} /></label>
                <label className="pp-small" style={{ display: 'grid', gap: 4, flex: 1 }}>Guests<input className="pp-input" inputMode="numeric" value={x.headcount} onChange={(e) => upd({ headcount: e.target.value.replace(/\D/g, '') })} /></label>
                <label className="pp-small" style={{ display: 'grid', gap: 4, flex: 1 }}>Valid till<input className="pp-input" type="date" value={x.validTill} onChange={(e) => upd({ validTill: e.target.value })} /></label>
              </div>
            );
          })}
          <div className="pp-row">
            <button type="button" className="pp-btn primary" disabled={d.poll.status === 'live' || d.poll.status === 'draft'} onClick={saveOffers}>Publish offers to organiser</button>
            {(d.poll.status === 'live' || d.poll.status === 'draft') && <span className="pp-small pp-muted">Available once the vote closes.</span>}
          </div>
          {msg && <p className="pp-small" role="status">{msg}</p>}
        </div>
      </main>
    </div>
  );
}
