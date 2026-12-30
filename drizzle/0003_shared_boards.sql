CREATE TABLE shared_boards (
  room TEXT PRIMARY KEY,
  reader_hash TEXT NOT NULL,
  revision INTEGER NOT NULL,
  snapshot TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
