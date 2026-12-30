CREATE TABLE court_turns (
  room TEXT PRIMARY KEY REFERENCES attendance_rooms(session_id),
  revision INTEGER NOT NULL,
  assignments TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE turn_devices (
  room TEXT NOT NULL REFERENCES attendance_rooms(session_id),
  device TEXT NOT NULL,
  checkin_id INTEGER NOT NULL REFERENCES checkins(id),
  endpoint TEXT UNIQUE,
  sent_match TEXT,
  retry_after INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (room,device)
);
--> statement-breakpoint
CREATE TABLE push_keys (
  id INTEGER PRIMARY KEY,
  public_key TEXT NOT NULL,
  private_key TEXT NOT NULL
);
