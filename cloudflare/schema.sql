-- The database for shared games (Cloudflare D1; the local test server uses the same file).
-- No address, name, device or exact time is kept: only the month a game arrived, so that old
-- ones can be deleted.
CREATE TABLE IF NOT EXISTS games (
  id       TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL, -- of the delete key, which only the sender has
  received TEXT NOT NULL, -- month, "2026-12"
  game     TEXT NOT NULL  -- JSON (src/share/sharedGame.ts)
);
CREATE TABLE IF NOT EXISTS days (
  day   TEXT PRIMARY KEY,
  games INTEGER NOT NULL -- how many arrived that day, for the daily limit
);
