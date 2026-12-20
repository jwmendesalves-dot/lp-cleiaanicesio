-- Daily counters per listing: visits and clicks sent by the public site (no personal data).
CREATE TABLE IF NOT EXISTS eventos (
  dia TEXT NOT NULL,
  slug TEXT NOT NULL,
  tipo TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (dia, slug, tipo)
);
