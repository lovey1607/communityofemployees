'use client';
// app/plan/[id]/share/page.tsx — the share kit: link, QR (drawn in the
// browser), a ready WhatsApp / Teams message and a printable A4 poster.

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import QRCode from 'qrcode';
import { api, describeApiError } from '@/lib/apiClient';
import { OCCASIONS, type Brief } from '@/lib/data/planner-types';
import { Steps, TopBar, useOrganiser } from '@/components/plan/PlanUI';

interface Payload {
  plan: { status: string; slug: string; title: string; brief: Brief; votingMode: string; closesAt: string | null; expectedHeadcount: number };
  results: { responses: number };
  voteUrl: string;
  guest?: boolean;
}

export default function SharePage() {
  const { id } = useParams<{ id: string }>();
  const { ready } = useOrganiser();
  const [d, setD] = useState<Payload | null>(null);
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    api.get<Payload>(`/api/plan/${id}`).then((x) => {
      setD(x);
      QRCode.toDataURL(x.voteUrl, { width: 440, margin: 1, color: { dark: '#1D1A17', light: '#FFFFFF' } }).then(setQr).catch(() => {});
    }).catch((e) => setErr(describeApiError(e)));
  }, [ready, id]);

  const closes = d?.plan.closesAt ? new Date(d.plan.closesAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  const occasion = OCCASIONS.find((o) => o.key === d?.plan.brief.occasion);
  const message = useMemo(() => d ? [
    `${occasion?.emoji ?? '🎉'} ${d.plan.title || occasion?.label || 'Team party'} — help pick the place!`,
    '',
    `Vote in 30 seconds (anonymous, no names): ${d.voteUrl}`,
    d.plan.votingMode === 'company_email' ? 'You’ll get a 6-digit code on your work email.' : '',
    closes ? `Voting closes ${closes}.` : '',
  ].filter(Boolean).join('\n') : '', [d, occasion, closes]);

  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(null), 1800); } catch { setCopied('Select and copy manually'); }
  };
  const live = d?.plan.status === 'live';

  return (
    <>
      <TopBar />
      <main className="pp-wrap" style={{ paddingBottom: 60 }}>
        <Steps id={id} at="share" live />
        <section className="pp-hero">
          <p className="pp-kicker">Step 4 · Share</p>
          <h1>{live ? 'The vote is live 🎉' : 'Vote link'}</h1>
          <p>{live ? `Drop it in the team group. ${d?.results.responses ?? 0} of ~${d?.plan.expectedHeadcount ?? 0} have voted so far.` : 'This vote is not live.'}</p>
        </section>
        {err && <p role="alert" className="pp-banner" style={{ background: 'var(--status-danger-soft)' }}>{err}</p>}
        {d?.guest && <div className="pp-banner info"><span>🔖</span><div><b>Bookmark this page.</b> You planned without signing up, so this vote is saved in this browser. Results and COE&apos;s final prices will show up here.</div></div>}
        {d && (
          <div className="pp-share">
            <div style={{ display: 'grid', gap: 14 }}>
              <div className="pp-card" style={{ display: 'grid', gap: 10 }}>
                <b>Vote link</b>
                <div className="pp-row">
                  <input className="pp-input" readOnly value={d.voteUrl} onFocus={(e) => e.currentTarget.select()} style={{ flex: 1, minWidth: 200 }} aria-label="Vote link" />
                  <button type="button" className="pp-btn dark" onClick={() => copy(d.voteUrl, 'Link copied')}>Copy</button>
                </div>
              </div>
              <div className="pp-card" style={{ display: 'grid', gap: 10 }}>
                <b>Ready-to-send message</b>
                <div className="pp-msg">{message}</div>
                <div className="pp-row">
                  <a className="pp-btn wa" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
                  <button type="button" className="pp-btn ghost" onClick={() => copy(message, 'Message copied — paste in Teams/Slack')}>Copy for Teams / Slack</button>
                  {typeof navigator !== 'undefined' && 'share' in navigator && (
                    <button type="button" className="pp-btn ghost" onClick={() => navigator.share({ text: message }).catch(() => {})}>More…</button>
                  )}
                </div>
                {copied && <p className="pp-small" role="status" style={{ margin: 0, color: 'var(--turf)' }}>✓ {copied}</p>}
              </div>
              <div className="pp-row">
                <Link className="pp-btn primary" href={`/plan/${id}/results`}>See live results →</Link>
                <a className="pp-btn ghost" href={`/v/${d.plan.slug}`} target="_blank" rel="noopener noreferrer">Preview the vote</a>
              </div>
            </div>
            <div className="pp-card" style={{ display: 'grid', gap: 12, justifyItems: 'center', textAlign: 'center' }}>
              <div className="pp-qr">{qr ? <img src={qr} alt="QR code for the vote link" /> : <span className="pp-muted">Drawing QR…</span>}</div>
              <p className="pp-small pp-muted" style={{ margin: 0 }}>Scan to vote · 30 seconds · anonymous</p>
              <div className="pp-row" style={{ justifyContent: 'center' }}>
                {qr && <a className="pp-btn ghost" href={qr} download={`vote-${d.plan.slug}.png`}>Download QR</a>}
                <button type="button" className="pp-btn dark" onClick={() => window.print()}>Print A4 poster</button>
              </div>
            </div>
          </div>
        )}
        {d && (
          <div className="pp-poster" aria-hidden="true">
            <h1>Vote for our team party</h1>
            <p style={{ fontSize: 26, margin: 0 }}>{d.plan.title || occasion?.label}</p>
            {qr && <img src={qr} alt="" />}
            <p style={{ fontSize: 24, margin: 0 }}>Scan · 30 seconds · anonymous</p>
            <p style={{ fontSize: 16, margin: 0 }}>{d.voteUrl}{closes ? ` · closes ${closes}` : ''}</p>
          </div>
        )}
      </main>
    </>
  );
}
