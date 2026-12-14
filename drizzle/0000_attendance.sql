CREATE TABLE attendance_rooms (
  session_id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  meeting_date TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  roster TEXT NOT NULL,
  processed TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE checkins (
  id INTEGER PRIMARY KEY,
  room TEXT NOT NULL REFERENCES attendance_rooms(session_id),
  name TEXT NOT NULL,
  grade TEXT NOT NULL,
  UNIQUE(room, name)
);
