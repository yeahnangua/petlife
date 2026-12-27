CREATE TABLE IF NOT EXISTS pet_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pet_id TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE
);

-- Restoring an archived pet should never replace a newer choice.
CREATE TRIGGER IF NOT EXISTS unset_archived_pet AFTER UPDATE OF archived ON pets
WHEN NEW.archived=1
BEGIN
  DELETE FROM pet_preferences WHERE user_id=NEW.user_id AND pet_id=NEW.id;
END;
