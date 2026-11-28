DROP INDEX IF EXISTS bookings_one_active_per_worker_per_job_idx;

CREATE UNIQUE INDEX bookings_one_active_per_worker_per_job_idx
  ON bookings (job_id, worker_id)
  WHERE job_id IS NOT NULL
    AND status IN ('PENDING_CONFIRMATION', 'CONFIRMED', 'IN_PROGRESS');
