'use client';
// app/v/[slug]/page.tsx — the team vote. Mobile-first and fast: one question
// per screen, single taps auto-advance, venue cards swipe (with ✓ / ✕
// buttons and ←/→ keys too). No name is ever asked for or stored.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform, type PanInfo } from 'framer-motion';
import { api, describeApiError } from '@/lib/apiClient';
import {
  ACTIVITIES, DRESS_CODES, DRINK_PREFS, FOOD_PREFS, rangeLabel,
  type PollQuestions, type PublicOption,
} from '@/lib/data/planner-types';
import { coverFor, TIER_LABEL } from '@/components/plan/PlanUI';

interface PollView {
  slug: string; title: string; occasion: { emoji: string; label: string } | null; date: string; timeWindow: string;
  status: 'live' | 'closed'; closesAt: string | null; votingMode: 'open' | 'company_email'; companyDomain: string | null;
  questions: PollQuestions; responses: number; expected: number;
}
interface Answers {
  attending: 'yes' | 'no' | 'maybe' | null; liked: string[]; favourite: string | null; food: string | null; drinks: string | null;
  dressCode: string | null; activities: string[]; needsCab: boolean | null; dropArea: string;
}
const EMPTY: Answers = { attending: null, liked: [], favourite: null, food: null, drinks: null, dressCode: null, activities: [], needsCab: null, dropArea: '' };
type Step = 'intro' | 'email' | 'code' | 'attending' | 'swipe' | 'favourite' | 'food' | 'drinks' | 'activities' | 'dress' | 'cab' | 'done';

const tokenKey = (slug: string) => `coe_vote_${slug}`;
const readToken = (slug: string) => { try { return localStorage.getItem(tokenKey(slug)); } catch { return null; } };
const saveToken = (slug: string, t: string) => { try { localStorage.setItem(tokenKey(slug), t); } catch { /* private mode: token lives for this visit only */ } };

export default function VotePage() {
  const { slug } = useParams<{ slug: string }>();
  const [poll, setPoll] = useState<PollView | null>(null);
  const [options, setOptions] = useState<PublicOption[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [a, setA] = useState<Answers>(EMPTY);
  const [step, setStep] = useState<Step>('intro');
  const [history, setHistory] = useState<Step[]>([]);
  const [hadVote, setHadVote] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ responses: number; expected: number; updated: boolean } | null>(null);

  const load = useCallback(async (t: string | null) => {
    const res = await fetch(`/api/v/${slug}`, { headers: t ? { 'x-voter-token': t } : {} });
    const body = await res.json();
    if (!body.ok) throw new Error(body.error?.message ?? 'This vote link is not active.');
    setPoll(body.data.poll); setOptions(body.data.options);
    if (body.data.mine) { setHadVote(true); setA({ ...EMPTY, ...body.data.mine, dropArea: body.data.mine.dropArea ?? '' }); }
    return body.data;
  }, [slug]);

  useEffect(() => {
    const t = readToken(slug);
    setToken(t);
    load(t).catch((e) => setErr(e.message));
  }, [slug, load]);

  const q = poll?.questions;
  // The order of screens, built from the questions the organiser switched on.
  const flowFor = useCallback((ans: Answers): Step[] => {
    if (!q) return [];
    const f: Step[] = [];
    if (q.attending) f.push('attending');
    if (ans.attending === 'no') return f;
    if (q.venue) f.push('swipe', 'favourite');
    if (q.food) f.push('food');
    if (q.drinks) f.push('drinks');
    if (q.activities) f.push('activities');
    if (q.dressCode) f.push('dress');
    if (q.cab) f.push('cab');
    return f;
  }, [q]);
  const flow = useMemo(() => flowFor(a), [flowFor, a]);

  const go = (s: Step) => { setHistory((h) => [...h, step]); setStep(s); setErr(null); window.scrollTo({ top: 0 }); };
  const back = () => setHistory((h) => { const p = h[h.length - 1]; if (p) setStep(p); return h.slice(0, -1); });
  const nextAfter = (s: Step, answers = a): Step | 'submit' => {
    const f = flowFor(answers);
    const i = f.indexOf(s);
    let n = f[i + 1];
    // Only one card liked? That's the favourite — skip the question.
    if (n === 'favourite' && answers.liked.length <= 1) n = f[i + 2];
    return n ?? 'submit';
  };

  async function begin() {
    setErr(null);
    if (poll?.votingMode === 'company_email' && !token) { go('email'); return; }
    if (!token) {
      setBusy(true);
      try { const d = await api.post<{ voterToken: string }>(`/api/v/${slug}/device`); setToken(d.voterToken); saveToken(slug, d.voterToken); }
      catch (e) { setErr(describeApiError(e)); setBusy(false); return; }
      setBusy(false);
    }
    go(flow[0] ?? 'done');
  }

  async function submit(final: Answers) {
    if (!token) { setErr('Your session expired — reload the page.'); return; }
    setBusy(true); setErr(null);
    try {
      const fav = final.favourite ?? (final.liked.length === 1 ? final.liked[0] : null);
      const d = await api.post<{ responses: number; expected: number; updated: boolean }>(`/api/v/${slug}`, {
        voterToken: token, attending: final.attending ?? 'yes', liked: final.liked, favourite: fav,
        food: final.food, drinks: final.drinks, dressCode: final.dressCode, activities: final.activities,
        needsCab: !!final.needsCab, dropArea: final.needsCab ? final.dropArea || null : null,
      });
      setDone(d); setHistory([]); setStep('done'); setHadVote(true);
    } catch (e) { setErr(describeApiError(e)); }
    setBusy(false);
  }

  const advance = (s: Step, answers: Answers) => { const n = nextAfter(s, answers); if (n === 'submit') void submit(answers); else go(n); };
  const pick = <K extends keyof Answers>(k: K, v: Answers[K], s: Step) => { const next = { ...a, [k]: v }; setA(next); setTimeout(() => advance(s, next), 160); };

  if (err && !poll) return <Shell><div className="vv-done"><div className="big">🔗</div><h1>Link not active</h1><p className="sub">{err}</p></div></Shell>;
  if (!poll || !q) return <Shell><p className="sub" style={{ marginTop: 40, textAlign: 'center' }}>Loading the vote…</p></Shell>;

  const progressIdx = Math.max(0, flow.indexOf(step));
  const header = (
    <div className="vv-head">
      {history.length > 0 && step !== 'done' ? <button type="button" className="vv-round" style={{ width: 40, height: 40, fontSize: 18 }} onClick={back} aria-label="Back">←</button> : <span className="who">{poll.occasion?.emoji} Team vote</span>}
      <span className="cnt">{poll.responses} of ~{poll.expected} voted</span>
    </div>
  );
  const dots = flow.length > 0 && flow.includes(step) && (
    <div className="vv-dots" aria-hidden="true">{flow.map((s, i) => <i key={s} className={i <= progressIdx ? 'on' : ''} />)}</div>
  );

  if (poll.status === 'closed' && step !== 'done') {
    return <Shell>{header}<div className="vv-done"><div className="big">🔒</div><h1>Voting has closed</h1><p className="sub">Thanks! The organiser has the results.</p></div></Shell>;
  }

  return (
    <Shell>
      {header}{dots}
      {err && <p role="alert" className="vv-note" style={{ color: 'var(--status-danger)', fontSize: 14 }}>{err}</p>}

      {step === 'intro' && (
        <div style={{ display: 'grid', gap: 14, marginTop: 24 }}>
          <div style={{ fontSize: 64 }} aria-hidden="true">{poll.occasion?.emoji ?? '🎉'}</div>
          <h1>{poll.title}</h1>
          <p className="sub">Help pick the place. {options.length} options · about 30 seconds · completely anonymous.</p>
          {poll.closesAt && <p className="sub" style={{ margin: 0 }}>⏳ Closes {new Date(poll.closesAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>}
          {hadVote && <div className="pp-banner ok" style={{ margin: 0 }}><span>✅</span><div>You&apos;ve already voted. You can change your answers until it closes.</div></div>}
          <Dock><button type="button" className="pp-btn primary block" disabled={busy} onClick={begin}>{hadVote ? 'Change my vote' : 'Start voting →'}</button></Dock>
          <Privacy />
        </div>
      )}

      {step === 'email' && <EmailStep slug={slug} domain={poll.companyDomain ?? ''} onToken={(t) => { setToken(t); saveToken(slug, t); load(t).then(() => { setHistory([]); setStep(flow[0] ?? 'attending'); }).catch(() => setStep(flow[0] ?? 'attending')); }} />}

      {step === 'attending' && (
        <Question title="Are you coming?" sub={poll.date ? `On ${new Date(poll.date + 'T12:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}` : 'Date to be confirmed'}>
          {([['yes', '🙌', 'Yes, count me in'], ['maybe', '🤔', 'Maybe'], ['no', '🙅', 'Can’t make it']] as const).map(([k, e, l]) => (
            <Choice key={k} on={a.attending === k} emoji={e} label={l} onClick={() => pick('attending', k, 'attending')} />
          ))}
        </Question>
      )}

      {step === 'swipe' && <Deck options={options} liked={a.liked} onDone={(liked) => { const next = { ...a, liked, favourite: liked.includes(a.favourite ?? '') ? a.favourite : null }; setA(next); advance('swipe', next); }} />}

      {step === 'favourite' && (
        <Question title="Your favourite?" sub="Of the ones you liked, which one most?">
          {options.filter((o) => a.liked.includes(o.packageId)).map((o) => (
            <Choice key={o.packageId} on={a.favourite === o.packageId} emoji={coverFor(o).emoji} label={o.label} hint={`${o.packageName} · ${rangeLabel(o.priceRange)}`} onClick={() => pick('favourite', o.packageId, 'favourite')} />
          ))}
        </Question>
      )}

      {step === 'food' && (
        <Question title="What do you eat?" sub="So the menu works for everyone.">
          {FOOD_PREFS.map((f) => <Choice key={f.key} on={a.food === f.key} emoji={f.emoji} label={f.label} onClick={() => pick('food', f.key, 'food')} />)}
        </Question>
      )}

      {step === 'drinks' && (
        <Question title="And to drink?" sub="Totally fine to skip the bar.">
          {DRINK_PREFS.map((f) => <Choice key={f.key} on={a.drinks === f.key} emoji={f.emoji} label={f.label} onClick={() => pick('drinks', f.key, 'drinks')} />)}
        </Question>
      )}

      {step === 'activities' && (
        <Question title="What would make it fun?" sub="Pick any — or none.">
          {ACTIVITIES.map((f) => (
            <Choice key={f.key} on={a.activities.includes(f.key)} emoji={f.emoji} label={f.label}
              onClick={() => setA({ ...a, activities: a.activities.includes(f.key) ? a.activities.filter((x) => x !== f.key) : [...a.activities, f.key] })} />
          ))}
          <Dock><button type="button" className="pp-btn primary block" disabled={busy} onClick={() => advance('activities', a)}>{nextAfter('activities') === 'submit' ? 'Submit my vote ✓' : a.activities.length ? 'Next →' : 'Skip →'}</button></Dock>
        </Question>
      )}

      {step === 'dress' && (
        <Question title="Dress code?" sub="Majority wins.">
          {DRESS_CODES.map((f) => <Choice key={f.key} on={a.dressCode === f.key} emoji={f.emoji} label={f.label} onClick={() => pick('dressCode', f.key, 'dress')} />)}
        </Question>
      )}

      {step === 'cab' && (
        <Question title="Need a cab home after?" sub="Only your drop area is used, to plan rides.">
          <Choice on={a.needsCab === false} emoji="🚶" label="No, I’m sorted" onClick={() => { const n = { ...a, needsCab: false }; setA(n); void submit(n); }} />
          <Choice on={a.needsCab === true} emoji="🚕" label="Yes, please" onClick={() => setA({ ...a, needsCab: true })} />
          {a.needsCab && (
            <>
              <input className="pp-input" autoFocus placeholder="Drop area, e.g. Sector 56" maxLength={40} value={a.dropArea} onChange={(e) => setA({ ...a, dropArea: e.target.value })} />
              <Dock><button type="button" className="pp-btn primary block" disabled={busy} onClick={() => submit(a)}>Submit my vote ✓</button></Dock>
            </>
          )}
        </Question>
      )}

      {step === 'done' && (
        <div className="vv-done">
          <div className="big" aria-hidden="true">🎉</div>
          <h1>{done?.updated ? 'Vote updated' : 'Thanks — vote in!'}</h1>
          <p className="sub">{done ? done.responses : poll.responses} of ~{done ? done.expected : poll.expected} have voted. You can change your answers until voting closes.</p>
          <button type="button" className="pp-btn ghost" onClick={() => { setHistory([]); setStep(flow[0] ?? 'intro'); }}>Change my answers</button>
          <a className="pp-small" href="/plan/new" style={{ marginTop: 18 }}>Planning your own team event? →</a>
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="vv"><main className="vv-in">{children}</main></div>;
}
function Dock({ children }: { children: React.ReactNode }) {
  return <div className="vv-dock"><div className="in">{children}</div></div>;
}
function Privacy() {
  return <p className="vv-note">🔒 Anonymous. We don&apos;t ask your name and never store your email — only your answers, used for this event and deleted 90 days after it.</p>;
}
function Question({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section style={{ marginTop: 10 }}>
      <h2>{title}</h2>
      {sub && <p className="sub">{sub}</p>}
      <div className="vv-choice">{children}</div>
    </section>
  );
}
function Choice({ on, emoji, label, hint, onClick }: { on: boolean; emoji: string; label: string; hint?: string; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}>
      <span className="e" aria-hidden="true">{emoji}</span>
      <span>{label}{hint && <small>{hint}</small>}</span>
    </button>
  );
}

// ─── company email → 6-digit code ───
function EmailStep({ slug, domain, onToken }: { slug: string; domain: string; onToken: (t: string) => void }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [dev, setDev] = useState<string | null>(null);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  async function send() {
    setBusy(true); setErr(null);
    try { const d = await api.post<{ devCode?: string }>(`/api/v/${slug}/otp`, { email }); setSent(true); setDev(d.devCode ?? null); setTimeout(() => boxes.current[0]?.focus(), 50); }
    catch (e) { setErr(describeApiError(e)); }
    setBusy(false);
  }
  async function verify(c: string) {
    setBusy(true); setErr(null);
    try { const d = await api.post<{ voterToken: string }>(`/api/v/${slug}/otp/verify`, { email, code: c }); onToken(d.voterToken); }
    catch (e) { setErr(describeApiError(e)); setCode(''); boxes.current[0]?.focus(); }
    setBusy(false);
  }
  const setDigit = (i: number, v: string) => {
    const digits = v.replace(/\D/g, '');
    if (digits.length > 1) { const c = digits.slice(0, 6); setCode(c); if (c.length === 6) void verify(c); else boxes.current[c.length]?.focus(); return; }
    const arr = code.padEnd(6, ' ').split('');
    arr[i] = digits || ' ';
    const c = arr.join('').replace(/\s+$/, '');
    setCode(c);
    if (digits && i < 5) boxes.current[i + 1]?.focus();
    if (c.replace(/\s/g, '').length === 6) void verify(c);
  };

  if (!sent) return (
    <section style={{ marginTop: 10 }}>
      <h2>Your work email</h2>
      <p className="sub">One vote per person. We send a code to <b>@{domain}</b> — your address is never stored or shown to anyone.</p>
      <input className="pp-input" type="email" inputMode="email" autoComplete="email" autoFocus placeholder={`you@${domain}`} value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && email) void send(); }} />
      {err && <p role="alert" className="vv-note" style={{ color: 'var(--status-danger)', fontSize: 14 }}>{err}</p>}
      <Dock><button type="button" className="pp-btn primary block" disabled={busy || !email.includes('@')} onClick={send}>{busy ? 'Sending…' : 'Send my code'}</button></Dock>
      <Privacy />
    </section>
  );
  return (
    <section style={{ marginTop: 10 }}>
      <h2>Enter the 6-digit code</h2>
      <p className="sub">Sent to {email}. <button type="button" className="pp-small" style={{ background: 'none', border: 0, color: 'var(--sky)', padding: 0, cursor: 'pointer' }} onClick={() => { setSent(false); setCode(''); }}>Change</button></p>
      <div className="vv-otp">
        {Array.from({ length: 6 }).map((_, i) => (
          <input key={i} ref={(el) => { boxes.current[i] = el; }} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} aria-label={`Digit ${i + 1}`} maxLength={i === 0 ? 6 : 1}
            value={code[i]?.trim() ?? ''} onChange={(e) => setDigit(i, e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Backspace' && !code[i]?.trim() && i > 0) boxes.current[i - 1]?.focus(); }} />
        ))}
      </div>
      {dev && <p className="vv-note"><span className="pp-sample">Dev</span> No mail server here — your code is {dev}</p>}
      {busy && <p className="vv-note">Checking…</p>}
      {err && <p role="alert" className="vv-note" style={{ color: 'var(--status-danger)', fontSize: 14 }}>{err}</p>}
      <p className="vv-note">Didn&apos;t get it? <button type="button" style={{ background: 'none', border: 0, color: 'var(--sky)', cursor: 'pointer' }} onClick={send}>Send again</button></p>
    </section>
  );
}

// ─── swipe deck ───
function Deck({ options, liked: initial, onDone }: { options: PublicOption[]; liked: string[]; onDone: (liked: string[]) => void }) {
  const [i, setI] = useState(0);
  const [liked, setLiked] = useState<string[]>(initial);
  const [exit, setExit] = useState<1 | -1>(1);
  const decide = useCallback((yes: boolean) => {
    const o = options[i];
    if (!o) return;
    const next = yes ? Array.from(new Set([...liked, o.packageId])) : liked.filter((x) => x !== o.packageId);
    setExit(yes ? 1 : -1); setLiked(next);
    if (i + 1 >= options.length) setTimeout(() => onDone(next), 220);
    setI(i + 1);
  }, [i, liked, options, onDone]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') decide(true); if (e.key === 'ArrowLeft') decide(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [decide]);
  return (
    <section>
      <h2 style={{ marginBottom: 4 }}>Swipe the venues</h2>
      <p className="sub" style={{ marginBottom: 6 }}>Right if you&apos;d go, left if not · {Math.min(i + 1, options.length)} of {options.length}</p>
      <div className="vv-deck">
        <AnimatePresence custom={exit}>
          {options.slice(i, i + 2).reverse().map((o, k, arr) => (
            <Card key={o.packageId} o={o} top={k === arr.length - 1} onDecide={decide} exitDir={exit} />
          ))}
        </AnimatePresence>
      </div>
      <div className="vv-actions">
        <button type="button" className="vv-round no" aria-label="Not for me" onClick={() => decide(false)}>✕</button>
        <button type="button" className="vv-round yes" aria-label="I'd go" onClick={() => decide(true)}>✓</button>
      </div>
      <p className="vv-hint">Tip: drag the card, tap the buttons, or use ← → keys</p>
    </section>
  );
}

function Card({ o, top, onDecide, exitDir }: { o: PublicOption; top: boolean; onDecide: (yes: boolean) => void; exitDir: 1 | -1 }) {
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], [-12, 12]);
  const yes = useTransform(x, [20, 110], [0, 1]);
  const no = useTransform(x, [-110, -20], [1, 0]);
  const c = coverFor(o);
  const end = (_: unknown, info: PanInfo) => {
    if (info.offset.x > 100 || info.velocity.x > 600) onDecide(true);
    else if (info.offset.x < -100 || info.velocity.x < -600) onDecide(false);
  };
  return (
    <motion.article
      className="vv-card"
      style={{ x, rotate, zIndex: top ? 2 : 1 }}
      drag={top ? 'x' : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.9}
      onDragEnd={end}
      initial={reduce ? false : { scale: top ? 1 : 0.95, y: top ? 0 : 10, opacity: 1 }}
      animate={{ scale: top ? 1 : 0.95, y: top ? 0 : 10 }}
      exit={reduce ? { opacity: 0 } : { x: exitDir * 420, opacity: 0, rotate: exitDir * 18, transition: { duration: 0.22 } }}
      aria-hidden={!top}
    >
      <div className="cv" style={{ background: c.background }}>
        <span className="emo" aria-hidden="true">{c.emoji}</span>
        <span className="n">{o.area}{o.distanceKm != null ? ` · ${o.distanceKm} km from office` : ''}</span>
        <motion.span className="vv-stamp yes" style={{ opacity: yes }}>YES</motion.span>
        <motion.span className="vv-stamp no" style={{ opacity: no }}>NOPE</motion.span>
      </div>
      <div className="bd">
        <h3>{o.label}</h3>
        <div className="price">{rangeLabel(o.priceRange)} <small>{o.allInclusiveNote.toLowerCase()}</small></div>
        <p className="sub" style={{ margin: 0 }}>{o.packageName} · {TIER_LABEL[o.drinkTier]} · {o.vibeTags.slice(0, 2).join(', ')}</p>
        <ul>
          {[...o.menu.startersVeg.slice(0, 2), ...o.menu.startersNonVeg.slice(0, 2), ...o.menu.mainsVeg.slice(0, 1), ...o.menu.mainsNonVeg.slice(0, 1)].map((d) => <li key={d}>{d}</li>)}
          {o.drinksSummary.slice(0, 2).map((d) => <li key={d}>{d}</li>)}
        </ul>
      </div>
    </motion.article>
  );
}
