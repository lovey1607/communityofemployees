/**
 * scripts/import-menus.ts — venue menu PDFs → reviewed package data.
 *
 *   npm run menus:import            extract text from data/menus/*.pdf → data/menus/extracted/
 *   npm run menus:review            print the review checklist for data/packages/*.json
 *   npm run menus:approve -- <id>   mark one venue file reviewed (it then goes live)
 *
 * The PDFs carry names, logos and exact prices, so they are git-ignored and
 * never served. Extraction uses `pdftotext` and falls back to `tesseract`
 * OCR for scanned menus; the JSON drafts in data/packages/ are then written
 * or corrected by hand from that text. Nothing reaches the site until a
 * person has checked it and run the approve step.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MENUS = 'data/menus';
const OUT = join(MENUS, 'extracted');
const PKGS = 'data/packages';
const has = (bin: string) => { try { execFileSync('which', [bin], { stdio: 'ignore' }); return true; } catch { return false; } };

function extract() {
  if (!has('pdftotext')) { console.error('pdftotext not found (brew install poppler / apt install poppler-utils). Fill the JSON by hand from the PDFs instead.'); process.exit(1); }
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(MENUS).filter((x) => x.toLowerCase().endsWith('.pdf'))) {
    const pdf = join(MENUS, f), txt = join(OUT, f.replace(/\.pdf$/i, '.txt'));
    execFileSync('pdftotext', ['-layout', pdf, txt]);
    let words = readFileSync(txt, 'utf8').split(/\s+/).filter(Boolean).length;
    if (words < 80 && has('pdftoppm') && has('tesseract')) {
      const dir = join(OUT, f.replace(/\.pdf$/i, '') + '-pages');
      mkdirSync(dir, { recursive: true });
      execFileSync('pdftoppm', ['-r', '60', '-png', pdf, join(dir, 'p')]);
      const text = readdirSync(dir).filter((p) => p.endsWith('.png')).sort().map((p) => execFileSync('tesseract', [join(dir, p), '-']).toString()).join('\n=== page ===\n');
      writeFileSync(txt, text);
      words = text.split(/\s+/).filter(Boolean).length;
      console.log(`OCR  ${f} → ${txt} (${words} words) — scanned menu, check every price`);
    } else console.log(`TEXT ${f} → ${txt} (${words} words)`);
  }
  console.log('\nNext: write or correct data/packages/<venue>.json from the text, then `npm run menus:review`.');
}

function review() {
  let pending = 0;
  for (const f of readdirSync(PKGS).filter((x) => x.endsWith('.json')).sort()) {
    const j = JSON.parse(readFileSync(join(PKGS, f), 'utf8'));
    const v = j.venue;
    const issues: string[] = [...(j.reviewNotes ?? [])];
    if (!v.lat || !v.lng) issues.push('No map position (lat/lng) — distance will not show.');
    if (!v.capacityMax) issues.push('Max capacity unknown.');
    if (v.nameVisibility !== 'public') issues.push(`Name is ${v.nameVisibility} — flip to "public" or "verified_only" only after the venue agrees.`);
    for (const p of j.packages) {
      if (!p.pricePerHead) issues.push(`${p.id}: missing price`);
      if (p.minPax == null) issues.push(`${p.id}: minimum group size missing`);
    }
    if (!j.reviewed) pending++;
    console.log(`\n${j.reviewed ? '✅' : '⬜'} ${v.displayName}  (${f}, ${j.packages.length} packages, source: ${j.source})`);
    for (const p of j.packages) console.log(`     ${p.name.padEnd(28)} ₹${p.pricePerHead}${p.taxesIncluded ? ' all-in' : ' + taxes'} · ${p.drinkTier}${p.minPax ? ` · ${p.minPax}+ pax` : ''}`);
    for (const i of issues) console.log(`   • ${i}`);
  }
  console.log(`\n${pending} venue file(s) still need review. Approve with: npm run menus:approve -- <venue-id>`);
}

function approve(id: string | undefined) {
  if (!id) { console.error('Usage: npm run menus:approve -- <venue-id>'); process.exit(1); }
  const file = join(PKGS, `${id}.json`);
  if (!existsSync(file)) { console.error(`No ${file}`); process.exit(1); }
  const j = JSON.parse(readFileSync(file, 'utf8'));
  j.reviewed = true;
  j.reviewedOn = new Date().toISOString().slice(0, 10);
  writeFileSync(file, JSON.stringify(j, null, 2) + '\n');
  console.log(`✅ ${j.venue.displayName} marked reviewed. It goes live on the next deploy (name stays ${j.venue.nameVisibility}).`);
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'review') review(); else if (cmd === 'approve') approve(arg); else extract();
