# Team Party Planner

**Brief → 10 ranged options → shortlist 3 → team votes anonymously → COE final offers for the top 2 → WhatsApp.**

## Routes

| Who | Route | What |
|---|---|---|
| Organiser | `/plan` | Home: verification banner, plans and their status |
| | `/plan/new` | Brief, one question per screen (`?q=` prefills from a sentence, `?edit=<id>` reopens a draft) |
| | `/plan/[id]/options` | 10 recommendations (ranges only), menu details, side-by-side compare, shortlist 2–5 |
| | `/plan/[id]/vote` | Voting mode, questions, closing time, expected headcount → **Start the vote** (needs an approved account) |
| | `/plan/[id]/share` | Link, QR, WhatsApp/Teams message, printable A4 poster |
| | `/plan/[id]/results` | Live aggregates, reminder, close early, final offers, WhatsApp handoff, phase-2 cards |
| Voter | `/v/[slug]` | Phone-first vote: (email → code) → coming? → swipe → favourite → food → drinks → fun → dress → cab |
| COE | `/admin/polls`, `/admin/polls/[id]` | Leads (new-lead badge), listed prices, enter final offers for the top 2, CSV |

APIs live under `/api/plan/*`, `/api/v/[slug]/*` and `/api/admin/polls/*`. Every input is validated with zod.

## Data: menus → packages
1. Put venue menu PDFs in `data/menus/`. They are git-ignored and never served.
2. Run `npm run menus:import` to extract text into `data/menus/extracted/`. It uses pdftotext, with tesseract OCR for scanned menus.
3. Write or correct `data/packages/<venue>.json` from that text.
4. Run `npm run menus:review` to see the checklist. It lists flagged prices, missing areas, minimum group sizes and name visibility.
5. Run `npm run menus:approve -- <venue-id>` once a person has checked a file. Only reviewed files are served in production.
   - To preview drafts on a live site, set `PLANNER_ALLOW_DRAFTS=1`. Drafts are labelled "Preview".

The 9 venue files in this repo come from the menus Lovey supplied on 29 Nov 2026 and are **all unreviewed**.

## Pricing and names
- **Where prices are read:** exact `pricePerHead` is read only in `lib/data/packages.ts`, which is server-only.
- **What browsers see:** a rounded range around the estimated all-in price. The estimate adds ~18% where the menu says "+ taxes".
- **Exact prices:** these first appear in COE's final offers, which an admin enters after the vote closes.
- **Venue names:** every venue starts as `nameVisibility: "masked"`, e.g. "Craft-beer taproom · DLF CyberHub". House-branded dish and beer names are scrubbed for masked venues (`identifyingTerms`).
  - `verified_only`: named to approved organisers, and to voters inside that organiser's poll.
  - `public`: named to signed-in viewers.
  - Public marketing pages never name venues.

## Voter privacy
- **No names:** a name is never asked for.
- **Open link / QR:** a signed random device token gives one vote per device.
- **Company email:** a 6-digit code goes to an address on the organiser's domain, and only `HMAC(pollId + email)` is stored. Needs SMTP; without it, the option is disabled in production.
- **Results:** aggregates only, and every breakdown is withheld below 5 responses.
- **Rate limits:** voters are limited by token or email hash, plus a generous ceiling per IP (offices share one IP).
- **Deletion:** `/api/maintenance` (daily cron) deletes responses 90 days after a vote closes, and deletes used or expired codes after a day.

## Environment
| Var | Purpose |
|---|---|
| `COE_WHATSAPP_NUMBER` | e.g. `918287773077` — handoff button. Missing → labelled demo mode |
| `COE_LEADS_EMAIL` | Optional; gets an email when a vote closes |
| `PLANNER_ALLOW_DRAFTS` | `1` serves unreviewed venue files (labelled "Preview") |
| `PLANNER_DEV_OTP` | `1` shows the voter code on screen when no SMTP is set. **Testing only — never in production** |

## Database
Migration `drizzle/0003_party_planner.sql` adds `polls`, `poll_options`, `poll_responses`, `poll_offers` and `email_otps`. Run `npm run db:migrate` against the **COE** database after deploy.

## Phase 2 (extension points)
These show as "Coming soon" cards on the results page:
- token booking;
- RSVP and reminders;
- QR check-in;
- safe ride home (`poll_responses.needs_cab` / `drop_area` already collected);
- add-ons (`activity_votes`).

`poll_offers` is the hand-off point for booking.

## Tests
`node scripts/party-planner-e2e.mjs` runs 27 checks across the whole flow on phone-sized windows, including:
- no venue names on screen;
- no exact prices in the API;
- one vote per email;
- the <5 suppression;
- final offers and the WhatsApp link.
