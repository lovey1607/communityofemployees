/**
 * scripts/leads.ts — latest party-planner plans with the organiser's details.
 *
 *   npx tsx --env-file=.env.neon scripts/leads.ts          # last 20
 *   npx tsx --env-file=.env.neon scripts/leads.ts lovey    # filter by name/mobile/company
 */
import { Pool } from 'pg';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) { console.error('DATABASE_URL is not set.'); process.exit(1); }
  const local = /@(localhost|127\.0\.0\.1)/.test(url);
  const pool = new Pool({ connectionString: url, ssl: local ? undefined : { rejectUnauthorized: true } });
  const q = (process.argv[2] ?? '').toLowerCase();
  const { rows } = await pool.query(
    `select p.slug, p.status, p.created_at, p.brief->>'occasion' as occasion, (p.brief->>'headcount')::int as headcount,
            (p.brief->>'budgetMin') || '–' || (p.brief->>'budgetMax') as budget, p.brief->>'hub' as area,
            cp.name, cp.mobile, cp.office_company_name as company,
            (select count(*)::int from poll_options o where o.poll_id = p.id) as shortlisted,
            (select count(*)::int from poll_responses r where r.poll_id = p.id) as votes
       from polls p left join corporate_profiles cp on cp.user_id = p.organiser_user_id
      where $1 = '' or lower(coalesce(cp.name,'') || ' ' || coalesce(cp.mobile,'') || ' ' || coalesce(cp.office_company_name,'')) like '%' || $1 || '%'
      order by p.created_at desc limit 20`,
    [q]
  );
  if (!rows.length) console.log('No plans found' + (q ? ` matching "${q}"` : '') + '.');
  for (const r of rows) {
    console.log(`#${r.slug}  ${r.status.padEnd(7)} ${new Date(r.created_at).toLocaleString('en-IN')}`);
    console.log(`   ${r.occasion ?? '?'} · ${r.headcount ?? '?'} people · ₹${r.budget}/head · ${r.area ?? ''} · ${r.shortlisted} shortlisted · ${r.votes} votes`);
    console.log(`   organiser: ${r.name || '(no name yet)'} · ${r.mobile || '(no number yet)'} · ${r.company || ''}`);
  }
  await pool.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
