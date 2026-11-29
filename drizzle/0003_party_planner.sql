-- 0003_party_planner.sql — Team Party Planner: briefs, team votes, final offers.
-- Voter privacy: no names are ever stored; voters are identified only by a
-- keyed hash (device token or work email), never the address itself.

CREATE TABLE IF NOT EXISTS polls (
  id                  TEXT PRIMARY KEY,
  slug                TEXT NOT NULL UNIQUE,
  organiser_user_id   TEXT NOT NULL REFERENCES users(id),
  company_domain      TEXT NOT NULL,
  title               TEXT NOT NULL DEFAULT '',
  brief               JSONB NOT NULL DEFAULT '{}'::jsonb,
  voting_mode         TEXT NOT NULL DEFAULT 'open' CHECK (voting_mode IN ('open','company_email')),
  questions           JSONB NOT NULL DEFAULT '{}'::jsonb,
  expected_headcount  INTEGER NOT NULL DEFAULT 0,
  closes_at           TIMESTAMPTZ,
  status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','live','closed','handed_to_coe')),
  results_snapshot    JSONB,
  published_at        TIMESTAMPTZ,
  closed_at           TIMESTAMPTZ,
  lead_seen_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS polls_organiser_idx ON polls (organiser_user_id);
CREATE INDEX IF NOT EXISTS polls_status_idx ON polls (status);

CREATE TABLE IF NOT EXISTS poll_options (
  id          TEXT PRIMARY KEY,
  poll_id     TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  package_id  TEXT NOT NULL,
  position    INTEGER NOT NULL DEFAULT 0,
  UNIQUE (poll_id, package_id)
);

CREATE TABLE IF NOT EXISTS poll_responses (
  id               TEXT PRIMARY KEY,
  poll_id          TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  voter_key_hash   TEXT NOT NULL,
  attending        TEXT NOT NULL CHECK (attending IN ('yes','no','maybe')),
  venue_votes      JSONB NOT NULL DEFAULT '{}'::jsonb,
  food_pref        TEXT,
  drinks_pref      TEXT,
  dress_code_vote  TEXT,
  activity_votes   JSONB NOT NULL DEFAULT '[]'::jsonb,
  needs_cab        BOOLEAN NOT NULL DEFAULT FALSE,
  drop_area        TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (poll_id, voter_key_hash)
);

CREATE TABLE IF NOT EXISTS poll_offers (
  id                     TEXT PRIMARY KEY,
  poll_id                TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  package_id             TEXT NOT NULL,
  final_price_per_head   INTEGER NOT NULL,
  total                  INTEGER NOT NULL,
  itemisation            JSONB NOT NULL DEFAULT '[]'::jsonb,
  valid_till             DATE NOT NULL,
  entered_by_admin_id    TEXT NOT NULL REFERENCES users(id),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (poll_id, package_id)
);

CREATE TABLE IF NOT EXISTS email_otps (
  id           TEXT PRIMARY KEY,
  email_hash   TEXT NOT NULL,
  poll_id      TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  code_hash    TEXT NOT NULL,
  attempts     INTEGER NOT NULL DEFAULT 0,
  expires_at   TIMESTAMPTZ NOT NULL,
  consumed_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS email_otps_lookup_idx ON email_otps (poll_id, email_hash);
