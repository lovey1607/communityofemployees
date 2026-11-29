'use client';
// app/admin/polls/page.tsx — COE console: every team vote, with a "new lead"
// badge on closed polls nobody at COE has opened yet.

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { api, describeApiError } from '@/lib/apiClient';
import '@/components/plan/plan.css';

interface Row { id: string; slug: string; title: string; status: string; brief: { headcount?: number; occasion?: string }; responses: number; expected: number; organiserEmail: string | null; organiserName: string | null; organiserMobile: string | null; company: string | null; companyDomain: string; newLead: boolean; createdAt: string }

export default function AdminPolls() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [filter, setFilter] = useState('all');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.get<{ polls: Row[] }>('/api/admin/polls').then((d) => setRows(d.polls)).catch((e) => setErr(describeApiError(e))); }, []);
  const list = useMemo(() => (rows ?? []).filter((r) => filter === 'all' || (filter === 'new' ? r.newLead : r.status === filter)), [rows, filter]);
  return (
    <div className="pp" style={{ minHeight: 'auto' }}>
      <main className="pp-wrap" style={{ padding: '20px 16px 60px' }}>
        <p className="pp-kicker">Party planner</p>
        <h1 style={{ fontSize: 30 }}>Team votes & leads</h1>
        <div className="pp-chips" style={{ margin: '14px 0' }}>
          {[['all', 'All'], ['new', '🔔 New leads'], ['live', 'Voting'], ['closed', 'Closed'], ['handed_to_coe', 'With COE'], ['draft', 'Drafts']].map(([k, l]) => <button key={k} type="button" className="pp-chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
        </div>
        {err && <p className="pp-banner" role="alert">{err}</p>}
        <div style={{ overflowX: 'auto' }}>
          <table className="pp-table">
            <thead><tr><th>Poll</th><th>Company</th><th>Status</th><th>Votes</th><th>Created</th><th /></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <td><b>#{r.slug}</b> {r.title}{r.newLead && <> <span className="pp-badge new">New lead</span></>}</td>
                  <td>{r.organiserName && r.organiserName !== 'Guest organiser' ? <b>{r.organiserName}</b> : <span className="pp-muted">Guest</span>}{r.organiserMobile ? <> · <a href={`https://wa.me/91${r.organiserMobile}`} target="_blank" rel="noopener noreferrer">+91 {r.organiserMobile}</a></> : null}<br /><span className="pp-small pp-muted">{r.company || (r.companyDomain?.startsWith('guest.') ? 'no company given' : r.companyDomain)}{r.organiserEmail && !r.organiserEmail.includes('@guest.') ? ` · ${r.organiserEmail}` : ''}</span></td>
                  <td><span className={`pp-badge ${r.status === 'live' ? 'live' : r.status === 'closed' ? 'closed' : ''}`}>{r.status}</span></td>
                  <td>{r.responses}/{r.expected}</td>
                  <td className="pp-small">{new Date(r.createdAt).toLocaleDateString('en-IN')}</td>
                  <td><Link className="pp-btn ghost" style={{ minHeight: 38 }} href={`/admin/polls/${r.id}`}>Open</Link></td>
                </tr>
              ))}
              {rows && !list.length && <tr><td colSpan={6} className="pp-muted">Nothing here.</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
