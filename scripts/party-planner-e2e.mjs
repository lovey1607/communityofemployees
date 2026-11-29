// scripts/party-planner-e2e.mjs — end-to-end smoke test of the Team Party
// Planner: brief → 10 ranged options → compare → shortlist 3 → company-email
// vote → 5 phones vote (no names stored) → live aggregates → close → COE
// enters final offers → organiser sees them → WhatsApp handoff.
//
//   BASE=http://localhost:3200 ORG_EMAIL=… ORG_PASSWORD=… ADMIN_EMAIL=… ADMIN_PASSWORD=… node scripts/party-planner-e2e.mjs
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';

const B = process.env.BASE ?? 'http://localhost:3200';
const OUT = 'research/screenshots/planner/';
mkdirSync(OUT, { recursive: true });
const NAMES = ['Bira 91', 'KOCA', 'Covah', 'Porche', 'Manhattan', 'Striker', 'One Door Down', 'SOI 7', 'Modern Indian Bistro'];
const EXACT = [1999, 2499, 2999, 3499, 3999, 4999, 4000, 4500, 5500, 7500, 3500, 4800, 9500, 1800, 2200, 2400, 2700, 3200, 3600, 4200, 1799, 2899, 4499, 2199, 6500, 1599, 3800, 4400, 2500, 2800, 5000];
let n = 0;
const ok = (name, cond, extra = '') => { if (!cond) { console.error(`✗ ${name} ${extra}`); process.exitCode = 1; throw new Error(name); } n++; console.log(`✓ ${name}`); };
const errs = [];
const b = await chromium.launch();
const ctx = async (opts = {}) => {
  const c = await b.newContext({ viewport: { width: 1280, height: 860 }, ...opts });
  const p = await c.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  return [c, p];
};
const login = async (p, email, password) => {
  const r = await p.request.post(`${B}/api/auth/login`, { data: { email, password }, headers: { origin: B } });
  if (!r.ok()) throw new Error(`login ${email} ${r.status()} ${await r.text()}`);
};
const noNames = (html) => !NAMES.some((nm) => html.includes(nm));

try {
  // ─── organiser: brief ───
  const [oc, o] = await ctx({ ...devices['iPhone 13'] });
  await o.goto(B); await login(o, process.env.ORG_EMAIL, process.env.ORG_PASSWORD);
  await o.goto(`${B}/plan/new?q=${encodeURIComponent('Diwali party for 45 people, 2500 per head near Cyber City')}`, { waitUntil: 'networkidle' });
  await o.screenshot({ path: `${OUT}01-brief.png` });
  ok('brief: one question per screen, prefilled from the sentence', (await o.textContent('main')).includes('What are we celebrating?'));
  await o.click('button:has-text("Diwali party")'); await o.waitForTimeout(200);
  ok('brief: occasion tap advances to headcount', (await o.textContent('h1')).includes('how many'));
  ok('brief: headcount prefilled (45)', (await o.textContent('.pp-big-num')).includes('45'));
  await o.click('button:has-text("Next")'); await o.click('button:has-text("Next")'); await o.click('button:has-text("Next")');
  await o.click('button:has-text("Cyber City")'); await o.waitForTimeout(200);
  await o.screenshot({ path: `${OUT}02-vibe.png` });
  await o.click('button:has-text("Show me 10 options")');
  await o.waitForURL(/\/options$/); await o.waitForSelector('.pp-opt');
  const id = o.url().split('/plan/')[1].split('/')[0];
  await o.screenshot({ path: `${OUT}03-options.png`, fullPage: true });
  const cards = await o.$$eval('.pp-opt', (e) => e.length);
  ok('options: 9–10 recommendations', cards >= 9, String(cards));
  const optHtml = await o.content();
  ok('options: no venue names (all masked)', noNames(optHtml));
  const api = await (await o.request.get(`${B}/api/plan/${id}`)).text();
  ok('API: no exact prices leave the server', !api.includes('pricePerHead') && !api.includes('displayName'));
  ok('options: shows ranges + budget badge', optHtml.includes('/head') && optHtml.includes('Fits your budget'));
  const btns = await o.$$('.pp-opt button:has-text("Shortlist")');
  for (const x of btns.slice(0, 3)) await x.click();
  ok('shortlist: tray counts 3', (await o.textContent('.pp-dock')).includes('3 shortlisted'));
  await o.click('.pp-dock button:has-text("Compare")'); await o.waitForSelector('.pp-compare');
  await o.screenshot({ path: `${OUT}04-compare.png`, fullPage: true });
  ok('compare: side-by-side table for 3', (await o.$$eval('.pp-compare thead td', (e) => e.length)) === 3);
  await o.click('.pp-dock button:has-text("Send top 3")'); await o.waitForURL(/\/vote$/); await o.waitForSelector('.pp-mode');
  await o.click('.pp-mode button:has-text("Company email")');
  await o.fill('input[aria-label="Your name"]', 'Test Organiser');
  await o.fill('input[aria-label="WhatsApp number"]', '9876543210');
  await o.screenshot({ path: `${OUT}05-vote-setup.png`, fullPage: true });
  await o.click('button:has-text("Start the vote")'); await o.waitForURL(/\/share$/); await o.waitForSelector('.pp-qr img');
  await o.screenshot({ path: `${OUT}06-share.png`, fullPage: true });
  const voteUrl = await o.inputValue('input[aria-label="Vote link"]');
  ok('share: vote link + QR + WhatsApp message', voteUrl.includes('/v/') && (await o.isVisible('a:has-text("Share on WhatsApp")')));
  const slug = voteUrl.split('/v/')[1];

  // ─── voters on phones ───
  const domain = process.env.ORG_EMAIL.split('@')[1];
  for (let i = 1; i <= 5; i++) {
    const [vc, v] = await ctx({ ...devices['Pixel 7'] });
    await v.goto(`${B}/v/${slug}`, { waitUntil: 'networkidle' });
    if (i === 1) await v.screenshot({ path: `${OUT}07-vote-intro.png` });
    if (i === 1) ok('vote: intro is anonymous, no name field', !(await v.$('input[name*="name" i]')) && (await v.textContent('body')).includes('Anonymous'));
    await v.click('button:has-text("Start voting")');
    await v.fill('input[type="email"]', `person${i}@${domain}`);
    await v.click('button:has-text("Send my code")');
    await v.waitForSelector('.vv-otp');
    const code = (await v.textContent('.vv-note:has-text("Dev")')).match(/\d{6}/)[0];
    if (i === 1) await v.screenshot({ path: `${OUT}08-vote-code.png` });
    await v.fill('input[aria-label="Digit 1"]', code); // paste-style fill auto-submits
    await v.waitForSelector('h2:has-text("Are you coming")');
    await v.click('button:has-text("Yes, count me in")');
    await v.waitForSelector('.vv-deck');
    if (i === 1) await v.screenshot({ path: `${OUT}09-vote-swipe.png` });
    if (i === 1) ok('vote: venue cards show ranges, not names', noNames(await v.content()) && (await v.textContent('.vv-card')).includes('/head'));
    // swipe right on the first card by dragging, then buttons for the rest
    const card = await v.$('.vv-card:last-child');
    const bx = await card.boundingBox();
    await v.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await v.mouse.down();
    await v.mouse.move(bx.x + bx.width / 2 + 220, bx.y + bx.height / 2, { steps: 8 }); await v.mouse.up();
    await v.waitForTimeout(350);
    await v.click(i % 2 ? 'button[aria-label="Not for me"]' : 'button[aria-label="I\'d go"]'); await v.waitForTimeout(300);
    await v.click('button[aria-label="I\'d go"]'); await v.waitForTimeout(400);
    await v.waitForSelector('h2:has-text("Your favourite")');
    await v.click('.vv-choice button >> nth=0');
    await v.waitForSelector('h2:has-text("What do you eat")');
    await v.click(`.vv-choice button >> nth=${i % 3}`);
    await v.waitForSelector('h2:has-text("And to drink")');
    await v.click(`.vv-choice button >> nth=${i % 4}`);
    await v.waitForSelector('h2:has-text("make it fun")');
    if (i === 1) await v.screenshot({ path: `${OUT}10-vote-fun.png` });
    await v.click('.vv-choice button:has-text("DJ")');
    await v.click('button:has-text("Submit my vote")');
    await v.waitForSelector('.vv-done');
    if (i === 1) await v.screenshot({ path: `${OUT}11-vote-done.png` });
    ok(`vote ${i}: done screen shows progress`, (await v.textContent('.vv-done')).includes(`${i} of ~`));
    if (i === 1) ok('vote: no horizontal scroll on a phone', await v.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await vc.close();
  }

  // same person can't vote twice — they update instead
  {
    const [vc, v] = await ctx({ ...devices['Pixel 7'] });
    const r1 = await v.request.post(`${B}/api/v/${slug}/otp`, { data: { email: `person1@${domain}` }, headers: { origin: B } });
    const code = (await r1.json()).data.devCode;
    const tok = (await (await v.request.post(`${B}/api/v/${slug}/otp/verify`, { data: { email: `person1@${domain}`, code }, headers: { origin: B } })).json()).data.voterToken;
    const opts = (await (await v.request.get(`${B}/api/v/${slug}`)).json()).data.options;
    const re = await (await v.request.post(`${B}/api/v/${slug}`, { data: { voterToken: tok, attending: 'maybe', liked: [opts[0].packageId], favourite: opts[0].packageId }, headers: { origin: B } })).json();
    ok('one vote per email: re-voting updates, count stays 5', re.data.updated === true && re.data.responses === 5);
    const bad = await v.request.post(`${B}/api/v/${slug}/otp`, { data: { email: 'someone@gmail.com' }, headers: { origin: B } });
    ok('company-email mode rejects other domains', bad.status() === 400);
    await vc.close();
  }

  // ─── organiser: live results, close ───
  await o.goto(`${B}/plan/${id}/results`, { waitUntil: 'networkidle' });
  await o.screenshot({ path: `${OUT}12-results-live.png`, fullPage: true });
  ok('results: 5 votes, breakdown visible from 5', (await o.textContent('.pp-stat')).startsWith('5') && (await o.isVisible('text=Venue ranking')));
  o.once('dialog', (d) => d.accept());
  await o.click('button:has-text("Close now")'); await o.waitForSelector('text=COE is preparing final offers');

  // ─── COE admin: lead + final offers ───
  const [ac, a] = await ctx();
  await a.goto(B); await login(a, process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  await a.goto(`${B}/admin/polls`, { waitUntil: 'networkidle' });
  ok('admin: closed poll flagged as a new lead', await a.isVisible(`tr:has-text("#${slug}") .pp-badge.new`));
  await a.goto(`${B}/admin/polls/${id}`, { waitUntil: 'networkidle' });
  const prices = await a.$$('input[inputmode="numeric"]');
  await prices[0].fill('2650'); await prices[2].fill('2890');
  await a.screenshot({ path: `${OUT}13-admin-offers.png`, fullPage: true });
  await a.click('button:has-text("Publish offers")'); await a.waitForSelector('text=Offers published');
  ok('admin: offers published', true);
  const csv = await (await a.request.get(`${B}/api/admin/polls/${id}/export`)).text();
  ok('export: aggregates only, no emails', csv.includes('responses') && !csv.includes('@'));
  await ac.close();

  // ─── organiser: final-2 + WhatsApp ───
  await o.goto(`${B}/plan/${id}/results`, { waitUntil: 'networkidle' });
  await o.screenshot({ path: `${OUT}14-final-offers.png`, fullPage: true });
  ok('organiser: exact final offers for the top 2', (await o.$$eval('.pp-offer', (e) => e.length)) === 2 && (await o.textContent('.pp-offer')).includes('₹2,650'));
  const wa = await o.getAttribute('a:has-text("Chat with COE on WhatsApp")', 'href');
  ok('handoff: WhatsApp link to COE with pre-filled poll summary', wa?.startsWith('https://wa.me/') && decodeURIComponent(wa).includes(`poll #${slug}`));
  await oc.close();
  void EXACT;
} finally {
  await b.close();
}
ok('no page errors', errs.length === 0, errs.join(' | ').slice(0, 300));
console.log(`\n${n} checks passed`);
