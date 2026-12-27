-- Ownership always follows the pet. Archived pets retain their history and
-- leave the active calendar until they are restored.
CREATE TABLE IF NOT EXISTS care_plans (
  id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('groom', 'weigh', 'play', 'restock', 'other')),
  due_on TEXT,
  every_days INTEGER NOT NULL DEFAULT 0 CHECK (every_days BETWEEN 0 AND 365),
  order_item_id TEXT REFERENCES order_items(id) ON DELETE SET NULL,
  revision INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS plans_by_pet ON care_plans(pet_id, due_on);

-- A completion is a snapshot, so renaming a recurring task leaves previous
-- entries intact. Only the most recent, unmodified action can be undone.
CREATE TABLE IF NOT EXISTS care_completions (
  plan_id TEXT NOT NULL REFERENCES care_plans(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  title TEXT NOT NULL,
  kind TEXT NOT NULL,
  due_on TEXT NOT NULL,
  done_on TEXT NOT NULL,
  PRIMARY KEY (plan_id, revision),
  UNIQUE (plan_id, done_on)
);
