-- Keep a revision even after the last customer leaves or an override is cleared.
-- Existing schedules begin at zero, with changes tracked in the writer's transaction.
CREATE TABLE IF NOT EXISTS store_slot_revisions (
  store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  booking_date TEXT NOT NULL,
  time_slot_id TEXT NOT NULL REFERENCES time_slots(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  PRIMARY KEY (store_id, booking_date, time_slot_id)
) WITHOUT ROWID;

CREATE TRIGGER IF NOT EXISTS slot_limit_added
AFTER INSERT ON store_slot_limits
BEGIN
  INSERT INTO store_slot_revisions VALUES (NEW.store_id, NEW.booking_date, NEW.time_slot_id, 1)
  ON CONFLICT DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER IF NOT EXISTS slot_limit_changed
AFTER UPDATE OF capacity ON store_slot_limits
WHEN NEW.capacity <> OLD.capacity
BEGIN
  INSERT INTO store_slot_revisions VALUES (NEW.store_id, NEW.booking_date, NEW.time_slot_id, 1)
  ON CONFLICT DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER IF NOT EXISTS slot_limit_removed
AFTER DELETE ON store_slot_limits
WHEN EXISTS (SELECT 1 FROM stores WHERE id = OLD.store_id)
 AND EXISTS (SELECT 1 FROM time_slots WHERE id = OLD.time_slot_id)
BEGIN
  INSERT INTO store_slot_revisions VALUES (OLD.store_id, OLD.booking_date, OLD.time_slot_id, 1)
  ON CONFLICT DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER IF NOT EXISTS slot_booking_added
AFTER INSERT ON bookings
BEGIN
  INSERT INTO store_slot_revisions VALUES (NEW.store_id, NEW.booking_date, NEW.time_slot_id, 1)
  ON CONFLICT DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER IF NOT EXISTS slot_booking_changed
AFTER UPDATE OF status, store_id, booking_date, time_slot_id ON bookings
BEGIN
  INSERT INTO store_slot_revisions VALUES (OLD.store_id, OLD.booking_date, OLD.time_slot_id, 1)
  ON CONFLICT DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER IF NOT EXISTS slot_booking_moved_in
AFTER UPDATE OF store_id, booking_date, time_slot_id ON bookings
WHEN (OLD.store_id, OLD.booking_date, OLD.time_slot_id) <> (NEW.store_id, NEW.booking_date, NEW.time_slot_id)
BEGIN
  INSERT INTO store_slot_revisions VALUES (NEW.store_id, NEW.booking_date, NEW.time_slot_id, 1)
  ON CONFLICT DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER IF NOT EXISTS slot_booking_removed
AFTER DELETE ON bookings
BEGIN
  INSERT INTO store_slot_revisions VALUES (OLD.store_id, OLD.booking_date, OLD.time_slot_id, 1)
  ON CONFLICT DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER IF NOT EXISTS slot_waitlist_added
AFTER INSERT ON booking_waitlist
BEGIN
  INSERT INTO store_slot_revisions VALUES (NEW.store_id, NEW.booking_date, NEW.time_slot_id, 1)
  ON CONFLICT DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER IF NOT EXISTS slot_waitlist_changed
AFTER UPDATE OF status, expires_at, created_at ON booking_waitlist
BEGIN
  INSERT INTO store_slot_revisions VALUES (NEW.store_id, NEW.booking_date, NEW.time_slot_id, 1)
  ON CONFLICT DO UPDATE SET revision = revision + 1;
END;

CREATE TRIGGER IF NOT EXISTS slot_waitlist_removed
AFTER DELETE ON booking_waitlist
WHEN OLD.status IN ('waiting', 'offered')
BEGIN
  INSERT INTO store_slot_revisions VALUES (OLD.store_id, OLD.booking_date, OLD.time_slot_id, 1)
  ON CONFLICT DO UPDATE SET revision = revision + 1;
END;
