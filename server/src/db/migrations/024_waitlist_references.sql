CREATE INDEX IF NOT EXISTS waitlist_by_store ON booking_waitlist(store_id);
CREATE INDEX IF NOT EXISTS waitlist_by_time_slot ON booking_waitlist(time_slot_id);
CREATE INDEX IF NOT EXISTS waitlist_by_service ON booking_waitlist(service_id);
CREATE INDEX IF NOT EXISTS waitlist_live ON booking_waitlist(status, expires_at, booking_date)
  WHERE status IN ('waiting', 'offered');
