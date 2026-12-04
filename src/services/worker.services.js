const pool = require("../config/db");
const { notifyUser } = require("./notification.services");

const normalizeTime = (value) => {
  if (!value) return null;
  const time = String(value);
  return time.length === 5 ? `${time}:00` : time;
};

const getWorkers = async (workerId = null) => {
  return pool.query(
    `
    SELECT u.id, u.name, u.phone, u.preferred_language AS "preferredLanguage",
      u.avatar_path AS "avatarPath", u.created_at AS "createdAt",
      wp.bio, wp.experience_years AS "experienceYears",
      wp.education_summary AS "educationSummary", wp.district, wp.city,
      wp.venue, wp.approval_status AS "approvalStatus",
      wp.availability_status AS "availabilityStatus",
      wp.average_rating AS "averageRating", wp.review_count AS "reviewCount",
      wp.created_at AS "profileCreatedAt", wp.updated_at AS "profileUpdatedAt",
      COALESCE(
        (
          SELECT json_agg(
            json_build_object(
              'id', c.id,
              'nameEn', c.name_en,
              'nameSi', c.name_si,
              'slug', c.slug,
              'icon', c.icon
            ) ORDER BY c.name_en
          )
          FROM worker_categories wc
          JOIN categories c ON c.id = wc.category_id AND c.is_active = TRUE
          WHERE wc.worker_id = u.id
        ),
        '[]'::json
      ) AS categories,
      COALESCE(
        (
          SELECT json_agg(
            json_build_object(
              'id', we.id,
              'companyName', we.company_name,
              'jobTitle', we.job_title,
              'description', we.description,
              'startDate', we.start_date,
              'endDate', we.end_date,
              'isCurrent', we.is_current
            ) ORDER BY we.created_at
          )
          FROM worker_experience we
          WHERE we.worker_id = u.id
        ),
        '[]'::json
      ) AS experiences,
      COALESCE(
        (
          SELECT json_agg(
            json_build_object(
              'id', edu.id,
              'institution', edu.institution,
              'qualification', edu.qualification,
              'description', edu.description,
              'startDate', edu.start_date,
              'endDate', edu.end_date
            ) ORDER BY edu.created_at
          )
          FROM worker_education edu
          WHERE edu.worker_id = u.id
        ),
        '[]'::json
      ) AS education,
      COALESCE(
        (
          SELECT json_agg(
            json_build_object(
              'id', wpj.id,
              'title', wpj.title,
              'description', wpj.description,
              'completedAt', wpj.completed_at
            ) ORDER BY wpj.created_at
          )
          FROM worker_portfolio wpj
          WHERE wpj.worker_id = u.id
        ),
        '[]'::json
      ) AS portfolio,
      COALESCE(
        (
          SELECT json_agg(
            json_build_object(
              'id', r.id,
              'bookingId', r.booking_id,
              'bookingDescription', review_booking.description,
              'jobId', r.job_id,
              'jobTitle', j.title,
              'customerName', customer.name,
              'rating', r.rating,
              'comment', r.comment,
              'createdAt', r.created_at
            ) ORDER BY r.created_at DESC
          )
          FROM reviews r
          JOIN users customer ON customer.id = r.customer_id
          LEFT JOIN jobs j ON j.id = r.job_id
          LEFT JOIN LATERAL (
            SELECT b.description
            FROM bookings b
            WHERE b.id = r.booking_id
              OR (
                r.booking_id IS NULL
                AND r.job_id IS NOT NULL
                AND b.job_id = r.job_id
                AND b.customer_id = r.customer_id
                AND b.worker_id = r.worker_id
              )
            ORDER BY COALESCE(b.id = r.booking_id, FALSE) DESC,
              b.created_at DESC
            LIMIT 1
          ) review_booking ON TRUE
          WHERE r.worker_id = u.id
        ),
        '[]'::json
      ) AS reviews
    FROM worker_profiles wp
    JOIN users u ON u.id = wp.user_id
    WHERE u.is_active = TRUE
      AND u.role = 'WORKER'
      AND wp.approval_status = 'APPROVED'
      AND ($1::uuid IS NULL OR u.id = $1)
    ORDER BY u.created_at DESC
    `,
    [workerId],
  );
};

const getAllWorkers = async () => {
  const result = await getWorkers();
  return result.rows;
};

const getWorkerById = async (workerId) => {
  const result = await getWorkers(workerId);
  return result.rows[0] || null;
};

const submitJobRequest = async (workerId, jobId, payload) => {
  const result = await pool.query(
    `
      INSERT INTO job_requests (job_id, worker_id, proposed_budget, message, proposed_date)
      SELECT j.id, wp.user_id, $3, $4, $5
      FROM jobs j
      JOIN worker_profiles wp ON wp.user_id = $1
      JOIN users u ON u.id = wp.user_id AND u.is_active = TRUE
      WHERE j.id = $2 AND j.status = 'OPEN' AND wp.approval_status = 'APPROVED'
        AND j.customer_id <> wp.user_id
      ON CONFLICT (job_id, worker_id) DO UPDATE
      SET proposed_budget = EXCLUDED.proposed_budget,
          message = EXCLUDED.message,
          proposed_date = EXCLUDED.proposed_date,
          status = 'PENDING',
          updated_at = NOW()
      WHERE job_requests.status IN ('REJECTED', 'WITHDRAWN')
      RETURNING id, job_id AS "jobId", worker_id AS "workerId",
        proposed_budget AS "proposedBudget", message,
        proposed_date AS "proposedDate", status,
        created_at AS "createdAt", updated_at AS "updatedAt"
    `,
    [
      workerId,
      jobId,
      payload.proposedBudget,
      payload.message,
      payload.proposedDate,
    ],
  );

  if (result.rowCount === 1) {
    const jobDetails = await pool.query(
      `SELECT customer_id, title FROM jobs WHERE id = $1`,
      [jobId],
    );
    const job = jobDetails.rows[0];
    if (job) {
      await notifyUser({
        userId: job.customer_id,
        type: "NEW_JOB_REQUEST",
        title: "New worker quotation",
        message: `A worker submitted a quotation for ${job.title}.`,
        data: { jobId, requestId: result.rows[0].id },
      });
    }
    return result.rows[0];
  }

  const statusResult = await pool.query(
    `
      SELECT j.status AS "jobStatus", wp.approval_status AS "approvalStatus",
        wp.user_id AS "workerId", j.customer_id AS "customerId",
        jr.status AS "existingRequestStatus"
      FROM jobs j
      LEFT JOIN worker_profiles wp ON wp.user_id = $1
      LEFT JOIN job_requests jr ON jr.job_id = j.id AND jr.worker_id = $1
      WHERE j.id = $2
    `,
    [workerId, jobId],
  );
  const state = statusResult.rows[0];
  if (!state) return { error: "JOB_NOT_FOUND" };
  if (!state.workerId || state.approvalStatus !== "APPROVED") {
    return { error: "WORKER_NOT_APPROVED" };
  }
  if (state.customerId === workerId) return { error: "OWN_JOB" };
  if (state.jobStatus !== "OPEN") return { error: "JOB_NOT_OPEN" };
  if (state.existingRequestStatus) return { error: "REQUEST_ALREADY_EXISTS" };
  return { error: "REQUEST_NOT_CREATED" };
};

const getJobRequestsForWorker = async (workerId, jobId) => {
  const result = await pool.query(
    `
      SELECT jr.id, jr.job_id AS "jobId", jr.worker_id AS "workerId",
        j.budget AS "jobBudget",
        u.name AS "workerName", u.avatar_path AS "workerAvatarPath",
        wp.bio AS "workerBio", wp.experience_years AS "experienceYears",
        wp.average_rating AS "averageRating", wp.review_count AS "reviewCount",
        jr.proposed_budget AS "proposedBudget", jr.message,
        jr.proposed_date AS "proposedDate", jr.status,
        jr.created_at AS "createdAt", jr.updated_at AS "updatedAt"
      FROM job_requests jr
      JOIN jobs j ON j.id = jr.job_id
      JOIN users u ON u.id = jr.worker_id
      JOIN worker_profiles wp ON wp.user_id = jr.worker_id
      WHERE jr.job_id = $1 AND jr.worker_id = $2
        AND jr.status <> 'WITHDRAWN'
    `,
    [jobId, workerId],
  );
  return result.rows;
};

const updateJobRequest = async (workerId, jobId, payload) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const jobResult = await client.query(
      `SELECT status FROM jobs WHERE id = $1 FOR UPDATE`,
      [jobId],
    );
    if (jobResult.rowCount === 0) {
      await client.query("ROLLBACK");
      return { error: "JOB_NOT_FOUND" };
    }
    if (jobResult.rows[0].status !== "OPEN") {
      await client.query("ROLLBACK");
      return { error: "JOB_NOT_OPEN" };
    }

    const result = await client.query(
      `
        UPDATE job_requests
        SET proposed_budget = $3, message = $4, proposed_date = $5,
          updated_at = NOW()
        WHERE job_id = $1 AND worker_id = $2 AND status = 'PENDING'
        RETURNING id, job_id AS "jobId", worker_id AS "workerId",
          proposed_budget AS "proposedBudget", message,
          proposed_date AS "proposedDate", status,
          created_at AS "createdAt", updated_at AS "updatedAt"
      `,
      [
        jobId,
        workerId,
        payload.proposedBudget,
        payload.message,
        payload.proposedDate,
      ],
    );
    if (result.rowCount === 0) {
      const existingResult = await client.query(
        `SELECT status FROM job_requests WHERE job_id = $1 AND worker_id = $2`,
        [jobId, workerId],
      );
      await client.query("ROLLBACK");
      return {
        error: existingResult.rowCount
          ? "REQUEST_NOT_EDITABLE"
          : "REQUEST_NOT_FOUND",
      };
    }

    await client.query("COMMIT");
    return result.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

const withdrawJobRequest = async (workerId, jobId) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const jobResult = await client.query(
      `SELECT status FROM jobs WHERE id = $1 FOR UPDATE`,
      [jobId],
    );
    if (jobResult.rowCount === 0) {
      await client.query("ROLLBACK");
      return { error: "JOB_NOT_FOUND" };
    }
    if (jobResult.rows[0].status !== "OPEN") {
      await client.query("ROLLBACK");
      return { error: "JOB_NOT_OPEN" };
    }

    const result = await client.query(
      `
        UPDATE job_requests
        SET status = 'WITHDRAWN', updated_at = NOW()
        WHERE job_id = $1 AND worker_id = $2 AND status = 'PENDING'
        RETURNING id, job_id AS "jobId", worker_id AS "workerId",
          proposed_budget AS "proposedBudget", message,
          proposed_date AS "proposedDate", status,
          created_at AS "createdAt", updated_at AS "updatedAt"
      `,
      [jobId, workerId],
    );
    if (result.rowCount === 0) {
      const existingResult = await client.query(
        `SELECT status FROM job_requests WHERE job_id = $1 AND worker_id = $2`,
        [jobId, workerId],
      );
      await client.query("ROLLBACK");
      return {
        error: existingResult.rowCount
          ? "REQUEST_NOT_EDITABLE"
          : "REQUEST_NOT_FOUND",
      };
    }

    await client.query("COMMIT");
    return result.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

const getBookingRequestsForWorker = async (workerId) => {
  const result = await pool.query(
    `
      SELECT b.id, b.job_id AS "jobId", j.title AS "jobTitle",
        b.customer_id AS "customerId", u.name AS "customerName",
        u.phone AS "customerPhone", b.worker_id AS "workerId",
        b.budget, j.budget AS "jobBudget",
        b.scheduled_date AS "scheduledDate", b.start_time AS "startTime",
        b.end_time AS "endTime", b.description, b.status,
        b.confirmed_at AS "confirmedAt", b.created_at AS "createdAt",
        b.updated_at AS "updatedAt"
      FROM bookings b
      JOIN users u ON u.id = b.customer_id
      LEFT JOIN jobs j ON j.id = b.job_id
      WHERE b.worker_id = $1
      ORDER BY CASE WHEN b.status = 'PENDING_CONFIRMATION' THEN 0 ELSE 1 END,
        b.created_at DESC
    `,
    [workerId],
  );
  return result.rows;
};

const getBookedSlotsForWorker = async (workerId) => {
  const result = await pool.query(
    `
      SELECT b.id, b.scheduled_date AS date,
        b.start_time AS start_time, b.end_time AS end_time,
        COALESCE((
          b.start_time = TIME '00:00:00'
          AND b.end_time >= TIME '23:59:59'
        ), FALSE) AS is_fully_booked
      FROM bookings b
      WHERE b.worker_id = $1
        AND b.status IN ('PENDING_CONFIRMATION', 'CONFIRMED', 'IN_PROGRESS')
        AND (b.scheduled_date >= CURRENT_DATE OR b.status = 'IN_PROGRESS')
      ORDER BY b.scheduled_date ASC, b.start_time ASC NULLS FIRST
    `,
    [workerId],
  );
  return result.rows;
};

const getBookingCustomerForWorker = async (workerId, customerId) => {
  const customerResult = await pool.query(
    `
      SELECT u.id, u.name, u.email, u.phone,
        u.preferred_language AS "preferredLanguage",
        u.avatar_path AS "avatarPath", u.created_at AS "createdAt",
        cp.address, cp.district, cp.city, cp.venue
      FROM users u
      LEFT JOIN customer_profiles cp ON cp.user_id = u.id
      WHERE u.id = $1 AND u.role = 'CUSTOMER'
        AND EXISTS (
          SELECT 1
          FROM bookings b
          WHERE b.customer_id = u.id AND b.worker_id = $2
        )
    `,
    [customerId, workerId],
  );
  const customer = customerResult.rows[0];
  if (!customer) return null;

  const bookingRequestsResult = await pool.query(
    `
      SELECT b.id, b.job_id AS "jobId", j.title AS "jobTitle",
        b.customer_id AS "customerId", b.worker_id AS "workerId",
        b.budget, j.budget AS "jobBudget",
        b.scheduled_date AS "scheduledDate", b.start_time AS "startTime",
        b.end_time AS "endTime", b.description, b.status,
        CASE WHEN cancellation.id IS NULL THEN NULL ELSE jsonb_build_object(
          'id', cancellation.id,
          'cancelledBy', cancellation.cancelled_by,
          'cancelledByRole', cancellation.cancelled_by_role,
          'reason', cancellation.reason,
          'cancelledAt', cancellation.created_at
        ) END AS cancellation,
        b.confirmed_at AS "confirmedAt", b.created_at AS "createdAt",
        b.updated_at AS "updatedAt"
      FROM bookings b
      LEFT JOIN jobs j ON j.id = b.job_id
      LEFT JOIN LATERAL (
        SELECT c.id, c.cancelled_by, c.cancelled_by_role,
          c.reason, c.created_at
        FROM cancellations c
        WHERE c.booking_id = b.id
          AND c.cancelled_by_role = 'CUSTOMER'
          AND c.cancelled_by = b.customer_id
        ORDER BY c.created_at DESC
        LIMIT 1
      ) cancellation ON TRUE
      WHERE b.customer_id = $1 AND b.worker_id = $2
      ORDER BY CASE WHEN b.status = 'PENDING_CONFIRMATION' THEN 0 ELSE 1 END,
        b.created_at DESC
    `,
    [customerId, workerId],
  );

  return { ...customer, bookingRequests: bookingRequestsResult.rows };
};

const listWorkerAvailability = async (workerId) => {
  const result = await pool.query(
    `
      SELECT id, availability_date AS "availabilityDate",
        start_time AS "startTime", end_time AS "endTime", status,
        booking_id AS "bookingId", created_at AS "createdAt",
        updated_at AS "updatedAt"
      FROM worker_availability
      WHERE worker_id = $1
      ORDER BY availability_date ASC, start_time ASC NULLS FIRST
    `,
    [workerId],
  );
  return result.rows;
};

const updateWorkerAvailabilityStatus = async (workerId, availabilityStatus) => {
  const result = await pool.query(
    `
      UPDATE worker_profiles
      SET availability_status = $2, updated_at = NOW()
      WHERE user_id = $1
      RETURNING availability_status AS "availabilityStatus"
    `,
    [workerId, availabilityStatus],
  );
  return result.rows[0] || null;
};

const saveWorkerAvailability = async (workerId, entries) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const workerResult = await client.query(
      `SELECT user_id FROM worker_profiles WHERE user_id = $1 FOR UPDATE`,
      [workerId],
    );
    if (workerResult.rowCount === 0) {
      const error = new Error("Worker profile not found");
      error.code = "WORKER_PROFILE_NOT_FOUND";
      throw error;
    }

    const saved = [];
    for (const entry of entries) {
      const result = await client.query(
        `
          INSERT INTO worker_availability
            (worker_id, availability_date, start_time, end_time, status)
          VALUES ($1, $2, $3, $4, $5)
          RETURNING id, availability_date AS "availabilityDate",
            start_time AS "startTime", end_time AS "endTime", status,
            booking_id AS "bookingId", created_at AS "createdAt",
            updated_at AS "updatedAt"
        `,
        [
          workerId,
          entry.availabilityDate,
          entry.startTime,
          entry.endTime,
          entry.status,
        ],
      );
      saved.push(result.rows[0]);
    }

    await client.query("COMMIT");
    return saved;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

const respondToBookingRequest = async (workerId, bookingId, payload) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const initialBookingResult = await client.query(
      `SELECT job_id FROM bookings WHERE id = $1 AND worker_id = $2`,
      [bookingId, workerId],
    );
    const initialBooking = initialBookingResult.rows[0];
    if (!initialBooking) {
      await client.query("ROLLBACK");
      return null;
    }

    let jobStatus;
    if (initialBooking.job_id) {
      const jobResult = await client.query(
        `SELECT status FROM jobs WHERE id = $1 FOR UPDATE`,
        [initialBooking.job_id],
      );
      jobStatus = jobResult.rows[0]?.status;
    }

    const bookingResult = await client.query(
      `SELECT id, job_id, status, scheduled_date, start_time, end_time FROM bookings WHERE id = $1 AND worker_id = $2 FOR UPDATE`,
      [bookingId, workerId],
    );
    const booking = bookingResult.rows[0];
    if (!booking) {
      await client.query("ROLLBACK");
      return null;
    }
    if (booking.status !== "PENDING_CONFIRMATION") {
      const error = new Error("Booking request is no longer pending");
      error.code = "BOOKING_NOT_PENDING";
      throw error;
    }

    let result;
    if (payload.decision === "ACCEPT") {
      if (booking.job_id && jobStatus !== "WORKER_SELECTED") {
        const error = new Error("Another worker has already been selected");
        error.code = "BOOKING_NOT_PENDING";
        throw error;
      }

      const scheduledDate = payload.scheduledDate || booking.scheduled_date;
      const startTime = payload.startTime ?? booking.start_time;
      const endTime = payload.endTime ?? booking.end_time;
      const conflictResult = await client.query(
        `
          SELECT id
          FROM bookings
          WHERE worker_id = $1 AND id <> $2 AND scheduled_date = $3::date
            AND status IN ('CONFIRMED', 'IN_PROGRESS')
            AND (
              start_time IS NULL OR end_time IS NULL OR
              $4::time IS NULL OR $5::time IS NULL OR
              (start_time < $5::time AND end_time > $4::time)
            )
          LIMIT 1
        `,
        [workerId, bookingId, scheduledDate, startTime, endTime],
      );
      if (conflictResult.rowCount > 0) {
        const error = new Error(
          "The worker already has a booking at that time",
        );
        error.code = "SCHEDULE_CONFLICT";
        throw error;
      }

      const calendarResult = await client.query(
        `
          SELECT start_time, end_time, status
          FROM worker_availability
          WHERE worker_id = $1 AND availability_date = $2::date
            AND booking_id IS NULL
        `,
        [workerId, scheduledDate],
      );
      const normalizedStartTime = normalizeTime(startTime);
      const normalizedEndTime = normalizeTime(endTime);
      const unavailableConflict = calendarResult.rows.some((slot) => {
        if (slot.status !== "UNAVAILABLE") return false;
        if (!slot.start_time || !slot.end_time || !startTime || !endTime) {
          return true;
        }
        return (
          normalizeTime(slot.start_time) < normalizedEndTime &&
          normalizeTime(slot.end_time) > normalizedStartTime
        );
      });
      const availableWindows = calendarResult.rows.filter(
        (slot) => slot.status === "AVAILABLE",
      );
      const fitsAvailableWindow = availableWindows.some((slot) => {
        if (!slot.start_time && !slot.end_time) return true;
        if (!startTime || !endTime || !slot.start_time || !slot.end_time) {
          return false;
        }
        return (
          normalizeTime(slot.start_time) <= normalizedStartTime &&
          normalizeTime(slot.end_time) >= normalizedEndTime
        );
      });
      if (
        unavailableConflict ||
        (availableWindows.length > 0 && !fitsAvailableWindow)
      ) {
        const error = new Error(
          "The booking does not fit the worker's available calendar",
        );
        error.code = "WORKER_UNAVAILABLE";
        throw error;
      }

      result = await client.query(
        `
          UPDATE bookings
          SET scheduled_date = COALESCE($1::date, scheduled_date),
            start_time = COALESCE($2::time, start_time),
            end_time = COALESCE($3::time, end_time),
            status = 'CONFIRMED', confirmed_at = NOW(), updated_at = NOW()
          WHERE id = $4
          RETURNING id, job_id AS "jobId", customer_id AS "customerId",
            worker_id AS "workerId", scheduled_date AS "scheduledDate",
            start_time AS "startTime", end_time AS "endTime", status,
            confirmed_at AS "confirmedAt", created_at AS "createdAt",
            updated_at AS "updatedAt"
        `,
        [
          payload.scheduledDate ?? null,
          payload.startTime ?? null,
          payload.endTime ?? null,
          bookingId,
        ],
      );
      if (booking.job_id) {
        await client.query(
          `UPDATE jobs SET status = 'SCHEDULED', updated_at = NOW() WHERE id = $1`,
          [booking.job_id],
        );
        await client.query(
          `
            UPDATE bookings
            SET status = 'CANCELLED', updated_at = NOW()
            WHERE job_id = $1 AND id <> $2 AND status = 'PENDING_CONFIRMATION'
          `,
          [booking.job_id, bookingId],
        );
        await client.query(
          `
            UPDATE job_requests
            SET status = 'REJECTED', updated_at = NOW()
            WHERE job_id = $1 AND worker_id <> $2
              AND status IN ('PENDING', 'SELECTED')
          `,
          [booking.job_id, workerId],
        );
      }
      await client.query(
        `
          INSERT INTO worker_availability
            (worker_id, availability_date, start_time, end_time, status, booking_id)
          VALUES ($1, $2, $3, $4, 'UNAVAILABLE', $5)
        `,
        [workerId, scheduledDate, startTime, endTime, bookingId],
      );
    } else {
      result = await client.query(
        `
          UPDATE bookings SET status = 'CANCELLED', updated_at = NOW()
          WHERE id = $1
          RETURNING id, job_id AS "jobId", customer_id AS "customerId",
            worker_id AS "workerId", scheduled_date AS "scheduledDate",
            start_time AS "startTime", end_time AS "endTime", status,
            confirmed_at AS "confirmedAt", created_at AS "createdAt",
            updated_at AS "updatedAt"
        `,
        [bookingId],
      );
      if (booking.job_id) {
        await client.query(
          `
            UPDATE job_requests
            SET status = 'PENDING', updated_at = NOW()
            WHERE job_id = $1 AND worker_id = $2 AND status = 'SELECTED'
          `,
          [booking.job_id, workerId],
        );
        await client.query(
          `
            UPDATE jobs
            SET status = 'OPEN', updated_at = NOW()
            WHERE id = $1 AND status = 'WORKER_SELECTED'
              AND NOT EXISTS (
                SELECT 1 FROM bookings
                WHERE job_id = $1 AND status = 'PENDING_CONFIRMATION'
              )
          `,
          [booking.job_id],
        );
      }
    }

    await client.query("COMMIT");
    const updatedBooking = result.rows[0];
    if (payload.decision === "ACCEPT") {
      await notifyUser({
        userId: updatedBooking.customerId,
        type: "BOOKING_CONFIRMED",
        title: "Booking confirmed",
        message: "The worker confirmed your booking date.",
        data: { bookingId, jobId: updatedBooking.jobId },
      });
    } else {
      await notifyUser({
        userId: updatedBooking.customerId,
        type: "BOOKING_REJECTED",
        title: "Booking request declined",
        message: "The worker declined your booking request.",
        data: { bookingId, jobId: updatedBooking.jobId },
      });
    }
    return updatedBooking;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

const cancelBooking = async (workerId, bookingId, reason) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const bookingResult = await client.query(
      `SELECT id, job_id, status FROM bookings WHERE id = $1 AND worker_id = $2 FOR UPDATE`,
      [bookingId, workerId],
    );
    const booking = bookingResult.rows[0];
    if (!booking) {
      await client.query("ROLLBACK");
      return null;
    }
    if (!["CONFIRMED", "IN_PROGRESS"].includes(booking.status)) {
      const error = new Error(
        "Only confirmed or in-progress bookings can be cancelled",
      );
      error.code = "BOOKING_NOT_CANCELLABLE";
      throw error;
    }

    await client.query(
      `INSERT INTO cancellations (job_id, booking_id, cancelled_by, cancelled_by_role, reason) VALUES ($1, $2, $3, 'WORKER', $4)`,
      [booking.job_id, booking.id, workerId, reason],
    );
    await client.query(
      `UPDATE bookings SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1`,
      [bookingId],
    );
    await client.query(
      `UPDATE worker_availability SET status = 'AVAILABLE', updated_at = NOW() WHERE booking_id = $1`,
      [bookingId],
    );
    if (booking.job_id) {
      await client.query(
        `UPDATE jobs SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1 AND status IN ('SCHEDULED', 'IN_PROGRESS')`,
        [booking.job_id],
      );
    }

    await client.query("COMMIT");
    return { bookingId, status: "CANCELLED" };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

const updateBookingWorkStatus = async (workerId, bookingId, status) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const bookingResult = await client.query(
      `SELECT id, job_id, status FROM bookings WHERE id = $1 AND worker_id = $2 FOR UPDATE`,
      [bookingId, workerId],
    );
    const booking = bookingResult.rows[0];
    if (!booking) {
      await client.query("ROLLBACK");
      return null;
    }

    const expectedStatus =
      status === "IN_PROGRESS" ? "CONFIRMED" : "IN_PROGRESS";
    if (booking.status !== expectedStatus) {
      const error = new Error(
        `Booking must be ${expectedStatus} before it can be marked ${status}`,
      );
      error.code = "INVALID_BOOKING_STATUS_TRANSITION";
      throw error;
    }

    const result = await client.query(
      `
        UPDATE bookings
        SET status = $1, updated_at = NOW()
        WHERE id = $2
        RETURNING id, job_id AS "jobId", customer_id AS "customerId",
          worker_id AS "workerId", scheduled_date AS "scheduledDate",
          start_time AS "startTime", end_time AS "endTime", status,
          confirmed_at AS "confirmedAt", created_at AS "createdAt",
          updated_at AS "updatedAt"
      `,
      [status, bookingId],
    );

    if (booking.job_id) {
      const jobResult =
        status === "COMPLETED"
          ? await client.query(
              `UPDATE jobs SET status = 'COMPLETED', updated_at = NOW() WHERE id = $1 RETURNING id`,
              [booking.job_id],
            )
          : await client.query(
              `UPDATE jobs SET status = 'IN_PROGRESS', updated_at = NOW() WHERE id = $1 AND status = 'SCHEDULED' RETURNING id`,
              [booking.job_id],
            );
      if (jobResult.rowCount === 0) {
        const error = new Error(
          "Job status does not allow this booking transition",
        );
        error.code = "INVALID_BOOKING_STATUS_TRANSITION";
        throw error;
      }
    }

    await client.query("COMMIT");
    return result.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

module.exports = {
  getAllWorkers,
  getWorkerById,
  submitJobRequest,
  getJobRequestsForWorker,
  updateJobRequest,
  withdrawJobRequest,
  getBookingRequestsForWorker,
  getBookedSlotsForWorker,
  getBookingCustomerForWorker,
  respondToBookingRequest,
  listWorkerAvailability,
  updateWorkerAvailabilityStatus,
  saveWorkerAvailability,
  cancelBooking,
  updateBookingWorkStatus,
};
