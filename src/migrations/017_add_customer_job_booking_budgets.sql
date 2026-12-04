ALTER TABLE jobs
  ADD COLUMN IF NOT EXISTS budget NUMERIC(12, 2);

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS budget NUMERIC(12, 2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'jobs_budget_positive'
      AND conrelid = 'jobs'::regclass
  ) THEN
    ALTER TABLE jobs
      ADD CONSTRAINT jobs_budget_positive
      CHECK (budget IS NULL OR budget > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'bookings_budget_positive'
      AND conrelid = 'bookings'::regclass
  ) THEN
    ALTER TABLE bookings
      ADD CONSTRAINT bookings_budget_positive
      CHECK (budget IS NULL OR budget > 0);
  END IF;
END
$$;
