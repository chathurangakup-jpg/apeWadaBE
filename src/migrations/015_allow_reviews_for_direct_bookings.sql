ALTER TABLE reviews
  ALTER COLUMN job_id DROP NOT NULL;

ALTER TABLE reviews
  ADD COLUMN IF NOT EXISTS booking_id UUID
    REFERENCES bookings(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS reviews_booking_id_unique_idx
  ON reviews (booking_id)
  WHERE booking_id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'reviews_job_or_booking_required'
      AND conrelid = 'reviews'::regclass
  ) THEN
    ALTER TABLE reviews
      ADD CONSTRAINT reviews_job_or_booking_required
      CHECK (job_id IS NOT NULL OR booking_id IS NOT NULL);
  END IF;
END
$$;
