ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE farming_guides
  ADD COLUMN IF NOT EXISTS translation_key TEXT;

UPDATE farming_guides
SET translation_key = CASE lower(title)
  WHEN 'start with a soil test' THEN 'soil-test'
  WHEN 'use water carefully' THEN 'water-care'
  WHEN 'integrated pest management' THEN 'integrated-pest-management'
  ELSE 'legacy-' || id::text
END
WHERE translation_key IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS farming_guides_translation_language_uq
  ON farming_guides(translation_key, language)
  WHERE translation_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS users_role_active_created_idx
  ON users(role, is_active, created_at DESC);
