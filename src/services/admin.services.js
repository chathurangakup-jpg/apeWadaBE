const pool = require("../config/db");
const { notifyUser } = require("./notification.services");

const CATEGORY_COLUMNS = {
  nameEn: "name_en",
  nameSi: "name_si",
  slug: "slug",
  icon: "icon",
  isActive: "is_active",
};

const ADMIN_USER_SELECT = `
  SELECT u.id, u.role, u.name, u.email, u.phone,
    u.preferred_language AS "preferredLanguage", u.is_active AS "isActive",
    u.last_login_at AS "lastLoginAt", u.created_at AS "createdAt",
    u.updated_at AS "updatedAt",
    CASE
      WHEN u.role = 'CUSTOMER' AND cp.user_id IS NOT NULL THEN
        jsonb_build_object(
          'address', cp.address, 'district', cp.district,
          'city', cp.city, 'venue', cp.venue,
          'createdAt', cp.created_at, 'updatedAt', cp.updated_at
        )
      WHEN u.role = 'WORKER' AND wp.user_id IS NOT NULL THEN
        jsonb_build_object(
          'bio', wp.bio, 'experienceYears', wp.experience_years,
          'educationSummary', wp.education_summary, 'district', wp.district,
          'city', wp.city, 'venue', wp.venue,
          'approvalStatus', wp.approval_status,
          'availabilityStatus', wp.availability_status,
          'averageRating', wp.average_rating, 'reviewCount', wp.review_count,
          'createdAt', wp.created_at, 'updatedAt', wp.updated_at,
          'categories', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'id', c.id, 'nameEn', c.name_en, 'nameSi', c.name_si,
              'slug', c.slug, 'icon', c.icon
            ) ORDER BY c.name_en)
            FROM worker_categories wc
            JOIN categories c ON c.id = wc.category_id
            WHERE wc.worker_id = u.id
          ), '[]'::jsonb),
          'experiences', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'id', we.id, 'companyName', we.company_name,
              'jobTitle', we.job_title, 'description', we.description,
              'startDate', we.start_date, 'endDate', we.end_date,
              'isCurrent', we.is_current
            ) ORDER BY we.created_at)
            FROM worker_experience we WHERE we.worker_id = u.id
          ), '[]'::jsonb),
          'education', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'id', we.id, 'institution', we.institution,
              'qualification', we.qualification, 'description', we.description,
              'startDate', we.start_date, 'endDate', we.end_date
            ) ORDER BY we.created_at)
            FROM worker_education we WHERE we.worker_id = u.id
          ), '[]'::jsonb),
          'portfolio', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'id', p.id, 'title', p.title, 'description', p.description,
              'completedAt', p.completed_at
            ) ORDER BY p.created_at)
            FROM worker_portfolio p WHERE p.worker_id = u.id
          ), '[]'::jsonb)
        )
      ELSE NULL
    END AS profile
  FROM users u
  LEFT JOIN customer_profiles cp ON cp.user_id = u.id
  LEFT JOIN worker_profiles wp ON wp.user_id = u.id
`;

const serializeCategory = (row) => ({
  id: row.id,
  nameEn: row.name_en,
  nameSi: row.name_si,
  slug: row.slug,
  icon: row.icon,
  isActive: row.is_active,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const listCategories = async () => {
  const result = await pool.query(
    `SELECT id, name_en, name_si, slug, icon, is_active, created_at, updated_at
     FROM categories
     ORDER BY name_en ASC`,
  );

  return result.rows.map(serializeCategory);
};

const createCategory = async (payload) => {
  const result = await pool.query(
    `INSERT INTO categories (name_en, name_si, slug, icon, is_active)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, name_en, name_si, slug, icon, is_active, created_at, updated_at`,
    [
      payload.nameEn,
      payload.nameSi ?? null,
      payload.slug,
      payload.icon ?? null,
      payload.isActive ?? true,
    ],
  );

  return serializeCategory(result.rows[0]);
};

const updateCategory = async (id, payload) => {
  const fields = Object.entries(payload);
  const assignments = fields.map(
    ([field], index) => `${CATEGORY_COLUMNS[field]} = $${index + 1}`,
  );
  const values = fields.map(([, value]) => value);
  values.push(id);

  const result = await pool.query(
    `UPDATE categories
     SET ${assignments.join(", ")}, updated_at = NOW()
     WHERE id = $${values.length}
     RETURNING id, name_en, name_si, slug, icon, is_active, created_at, updated_at`,
    values,
  );

  return result.rows[0] ? serializeCategory(result.rows[0]) : null;
};

const deleteCategory = async (id) => {
  const result = await pool.query(
    `DELETE FROM categories
     WHERE id = $1
     RETURNING id`,
    [id],
  );

  return result.rows[0] || null;
};

const listAdminUsers = async (role) => {
  const result = await pool.query(
    `${ADMIN_USER_SELECT}
     WHERE u.role IN ('CUSTOMER', 'WORKER')
       AND ($1::VARCHAR IS NULL OR u.role = $1)
     ORDER BY u.created_at DESC`,
    [role],
  );
  return result.rows;
};

const getAdminCustomerById = async (customerId) => {
  const customerResult = await pool.query(
    `
      SELECT u.id, u.role, u.name, u.email, u.phone,
        u.preferred_language AS "preferredLanguage",
        u.avatar_path AS "avatarPath", u.is_active AS "isActive",
        u.last_login_at AS "lastLoginAt", u.created_at AS "createdAt",
        u.updated_at AS "updatedAt",
        jsonb_build_object(
          'address', cp.address, 'district', cp.district,
          'city', cp.city, 'venue', cp.venue,
          'createdAt', cp.created_at, 'updatedAt', cp.updated_at
        ) AS profile
      FROM users u
      LEFT JOIN customer_profiles cp ON cp.user_id = u.id
      WHERE u.id = $1 AND u.role = 'CUSTOMER'
    `,
    [customerId],
  );
  const customer = customerResult.rows[0];
  if (!customer) return null;

  const [jobsResult, bookingsResult, reviewsResult] = await Promise.all([
    pool.query(
      `
        SELECT j.id, j.title, j.description, j.category_id AS "categoryId",
          c.name_en AS "categoryNameEn", c.name_si AS "categoryNameSi",
          c.slug AS "categorySlug", j.district, j.city, j.venue, j.budget,
          j.preferred_date AS "preferredDate", j.status,
          j.approved_by AS "approvedBy", j.approved_at AS "approvedAt",
          j.rejection_reason AS "rejectionReason",
          j.created_at AS "createdAt", j.updated_at AS "updatedAt",
          COALESCE((
            SELECT json_agg(json_build_object(
              'id', ji.id, 'storagePath', ji.storage_path,
              'originalFilename', ji.original_filename, 'mimeType', ji.mime_type,
              'fileSize', ji.file_size, 'sortOrder', ji.sort_order,
              'createdAt', ji.created_at
            ) ORDER BY ji.sort_order, ji.created_at)
            FROM job_images ji WHERE ji.job_id = j.id
          ), '[]'::json) AS images
        FROM jobs j
        JOIN categories c ON c.id = j.category_id
        WHERE j.customer_id = $1
        ORDER BY j.created_at DESC
      `,
      [customerId],
    ),
    pool.query(
      `
        SELECT b.id, b.job_id AS "jobId", j.title AS "jobTitle",
          b.worker_id AS "workerId", worker.name AS "workerName",
          worker.email AS "workerEmail", worker.phone AS "workerPhone",
          b.budget, b.scheduled_date AS "scheduledDate",
          b.start_time AS "startTime", b.end_time AS "endTime",
          b.description, b.status, b.confirmed_at AS "confirmedAt",
          b.created_at AS "createdAt", b.updated_at AS "updatedAt",
          CASE WHEN cancellation.id IS NULL THEN NULL ELSE jsonb_build_object(
            'id', cancellation.id, 'cancelledBy', cancellation.cancelled_by,
            'cancelledByRole', cancellation.cancelled_by_role,
            'reason', cancellation.reason, 'cancelledAt', cancellation.created_at
          ) END AS cancellation
        FROM bookings b
        LEFT JOIN jobs j ON j.id = b.job_id
        JOIN users worker ON worker.id = b.worker_id
        LEFT JOIN LATERAL (
          SELECT c.id, c.cancelled_by, c.cancelled_by_role,
            c.reason, c.created_at
          FROM cancellations c
          WHERE c.booking_id = b.id
          ORDER BY c.created_at DESC
          LIMIT 1
        ) cancellation ON TRUE
        WHERE b.customer_id = $1
        ORDER BY b.created_at DESC
      `,
      [customerId],
    ),
    pool.query(
      `
        SELECT r.id, r.job_id AS "jobId", r.booking_id AS "bookingId",
          r.worker_id AS "workerId", worker.name AS "workerName",
          j.title AS "jobTitle", r.rating, r.comment,
          r.created_at AS "createdAt", r.updated_at AS "updatedAt"
        FROM reviews r
        JOIN users worker ON worker.id = r.worker_id
        LEFT JOIN jobs j ON j.id = r.job_id
        WHERE r.customer_id = $1
        ORDER BY r.created_at DESC
      `,
      [customerId],
    ),
  ]);

  return {
    ...customer,
    jobs: jobsResult.rows,
    bookings: bookingsResult.rows,
    reviews: reviewsResult.rows,
  };
};

const getAdminJobById = async (jobId) => {
  const jobResult = await pool.query(
    `
      SELECT j.id, j.customer_id AS "customerId", j.title, j.description,
        j.category_id AS "categoryId", c.name_en AS "categoryNameEn",
        c.name_si AS "categoryNameSi", c.slug AS "categorySlug",
        j.district, j.city, j.venue, j.budget,
        j.preferred_date AS "preferredDate", j.status,
        j.approved_by AS "approvedBy", j.approved_at AS "approvedAt",
        j.rejection_reason AS "rejectionReason",
        j.created_at AS "createdAt", j.updated_at AS "updatedAt",
        json_build_object(
          'id', customer.id, 'name', customer.name, 'email', customer.email,
          'phone', customer.phone, 'avatarPath', customer.avatar_path
        ) AS customer,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', ji.id, 'storagePath', ji.storage_path,
            'originalFilename', ji.original_filename, 'mimeType', ji.mime_type,
            'fileSize', ji.file_size, 'sortOrder', ji.sort_order,
            'createdAt', ji.created_at
          ) ORDER BY ji.sort_order, ji.created_at)
          FROM job_images ji WHERE ji.job_id = j.id
        ), '[]'::json) AS images
      FROM jobs j
      JOIN categories c ON c.id = j.category_id
      JOIN users customer ON customer.id = j.customer_id
      WHERE j.id = $1
    `,
    [jobId],
  );
  const job = jobResult.rows[0];
  if (!job) return null;

  const [requestsResult, bookingsResult, reviewsResult] = await Promise.all([
    pool.query(
      `
        SELECT jr.id, jr.worker_id AS "workerId", worker.name AS "workerName",
          worker.email AS "workerEmail", worker.phone AS "workerPhone",
          jr.proposed_budget AS "proposedBudget", jr.message,
          jr.proposed_date AS "proposedDate", jr.status,
          jr.created_at AS "createdAt", jr.updated_at AS "updatedAt"
        FROM job_requests jr
        JOIN users worker ON worker.id = jr.worker_id
        WHERE jr.job_id = $1
        ORDER BY jr.created_at ASC
      `,
      [jobId],
    ),
    pool.query(
      `
        SELECT b.id, b.customer_id AS "customerId", customer.name AS "customerName",
          b.worker_id AS "workerId", worker.name AS "workerName",
          b.budget, b.scheduled_date AS "scheduledDate",
          b.start_time AS "startTime", b.end_time AS "endTime",
          b.description, b.status, b.confirmed_at AS "confirmedAt",
          b.created_at AS "createdAt", b.updated_at AS "updatedAt",
          CASE WHEN cancellation.id IS NULL THEN NULL ELSE jsonb_build_object(
            'id', cancellation.id, 'cancelledBy', cancellation.cancelled_by,
            'cancelledByRole', cancellation.cancelled_by_role,
            'reason', cancellation.reason, 'cancelledAt', cancellation.created_at
          ) END AS cancellation
        FROM bookings b
        JOIN users customer ON customer.id = b.customer_id
        JOIN users worker ON worker.id = b.worker_id
        LEFT JOIN LATERAL (
          SELECT c.id, c.cancelled_by, c.cancelled_by_role,
            c.reason, c.created_at
          FROM cancellations c
          WHERE c.booking_id = b.id
          ORDER BY c.created_at DESC
          LIMIT 1
        ) cancellation ON TRUE
        WHERE b.job_id = $1
        ORDER BY b.created_at DESC
      `,
      [jobId],
    ),
    pool.query(
      `
        SELECT r.id, r.booking_id AS "bookingId", r.customer_id AS "customerId",
          customer.name AS "customerName", r.worker_id AS "workerId",
          worker.name AS "workerName", r.rating, r.comment,
          r.created_at AS "createdAt", r.updated_at AS "updatedAt"
        FROM reviews r
        JOIN users customer ON customer.id = r.customer_id
        JOIN users worker ON worker.id = r.worker_id
        WHERE r.job_id = $1
        ORDER BY r.created_at DESC
      `,
      [jobId],
    ),
  ]);

  return {
    ...job,
    requests: requestsResult.rows,
    bookings: bookingsResult.rows,
    reviews: reviewsResult.rows,
  };
};

const getAdminWorkerById = async (workerId) => {
  const workerResult = await pool.query(
    `
      SELECT u.id, u.role, u.name, u.email, u.phone,
        u.preferred_language AS "preferredLanguage",
        u.avatar_path AS "avatarPath", u.is_active AS "isActive",
        u.last_login_at AS "lastLoginAt", u.created_at AS "createdAt",
        u.updated_at AS "updatedAt",
        wp.bio, wp.experience_years AS "experienceYears",
        wp.education_summary AS "educationSummary", wp.district, wp.city,
        wp.venue, wp.approval_status AS "approvalStatus",
        wp.approved_by AS "approvedBy", wp.approved_at AS "approvedAt",
        wp.approval_reason AS "approvalReason",
        wp.availability_status AS "availabilityStatus",
        wp.average_rating AS "averageRating", wp.review_count AS "reviewCount",
        wp.created_at AS "profileCreatedAt",
        wp.updated_at AS "profileUpdatedAt"
      FROM users u
      JOIN worker_profiles wp ON wp.user_id = u.id
      WHERE u.id = $1 AND u.role = 'WORKER'
    `,
    [workerId],
  );

  const worker = workerResult.rows[0];
  if (!worker) return null;

  const [
    categoriesResult,
    experiencesResult,
    educationResult,
    portfolioResult,
    reviewsResult,
    requestsResult,
    bookingsResult,
    bookingDatesResult,
    availabilityResult,
  ] = await Promise.all([
    pool.query(
      `
        SELECT c.id, c.name_en AS "nameEn", c.name_si AS "nameSi",
          c.slug, c.icon
        FROM worker_categories wc
        JOIN categories c ON c.id = wc.category_id
        WHERE wc.worker_id = $1
        ORDER BY c.name_en
      `,
      [workerId],
    ),
    pool.query(
      `
        SELECT id, company_name AS "companyName", job_title AS "jobTitle",
          description, start_date AS "startDate", end_date AS "endDate",
          is_current AS "isCurrent", created_at AS "createdAt",
          updated_at AS "updatedAt"
        FROM worker_experience
        WHERE worker_id = $1
        ORDER BY created_at
      `,
      [workerId],
    ),
    pool.query(
      `
        SELECT id, institution, qualification, description,
          start_date AS "startDate", end_date AS "endDate",
          created_at AS "createdAt", updated_at AS "updatedAt"
        FROM worker_education
        WHERE worker_id = $1
        ORDER BY created_at
      `,
      [workerId],
    ),
    pool.query(
      `
        SELECT id, title, description, completed_at AS "completedAt",
          created_at AS "createdAt", updated_at AS "updatedAt"
        FROM worker_portfolio
        WHERE worker_id = $1
        ORDER BY created_at
      `,
      [workerId],
    ),
    pool.query(
      `
        SELECT r.id, r.job_id AS "jobId", r.booking_id AS "bookingId",
          r.customer_id AS "customerId", customer.name AS "customerName",
          customer.email AS "customerEmail", customer.avatar_path AS "customerAvatarPath",
          j.title AS "jobTitle", j.description AS "jobDescription",
          r.rating, r.comment, r.created_at AS "createdAt",
          r.updated_at AS "updatedAt"
        FROM reviews r
        JOIN users customer ON customer.id = r.customer_id
        LEFT JOIN jobs j ON j.id = r.job_id
        WHERE r.worker_id = $1
        ORDER BY r.created_at DESC
      `,
      [workerId],
    ),
    pool.query(
      `
        SELECT jr.id, jr.job_id AS "jobId", jr.worker_id AS "workerId",
          jr.proposed_budget AS "proposedBudget", jr.message,
          jr.proposed_date AS "proposedDate", jr.status,
          jr.created_at AS "createdAt", jr.updated_at AS "updatedAt",
          j.title AS "jobTitle", j.description AS "jobDescription",
          j.budget AS "jobBudget", j.status AS "jobStatus",
          j.district, j.city, j.venue, j.preferred_date AS "preferredDate",
          j.customer_id AS "customerId", customer.name AS "customerName",
          customer.email AS "customerEmail",
          customer.phone AS "customerPhone"
        FROM job_requests jr
        JOIN jobs j ON j.id = jr.job_id
        JOIN users customer ON customer.id = j.customer_id
        WHERE jr.worker_id = $1
        ORDER BY jr.created_at DESC
      `,
      [workerId],
    ),
    pool.query(
      `
        SELECT b.id, b.job_id AS "jobId", b.worker_id AS "workerId",
          b.customer_id AS "customerId", b.budget,
          b.scheduled_date AS "scheduledDate", b.start_time AS "startTime",
          b.end_time AS "endTime", b.description, b.status,
          b.confirmed_at AS "confirmedAt", b.created_at AS "createdAt",
          b.updated_at AS "updatedAt",
          j.title AS "jobTitle", j.description AS "jobDescription",
          j.budget AS "jobBudget", j.status AS "jobStatus",
          customer.name AS "customerName", customer.email AS "customerEmail",
          customer.phone AS "customerPhone",
          customer.avatar_path AS "customerAvatarPath",
          CASE WHEN cancellation.id IS NULL THEN NULL ELSE jsonb_build_object(
            'id', cancellation.id,
            'cancelledBy', cancellation.cancelled_by,
            'cancelledByRole', cancellation.cancelled_by_role,
            'reason', cancellation.reason,
            'cancelledAt', cancellation.created_at
          ) END AS cancellation
        FROM bookings b
        JOIN users customer ON customer.id = b.customer_id
        LEFT JOIN jobs j ON j.id = b.job_id
        LEFT JOIN LATERAL (
          SELECT c.id, c.cancelled_by, c.cancelled_by_role,
            c.reason, c.created_at
          FROM cancellations c
          WHERE c.booking_id = b.id
          ORDER BY c.created_at DESC
          LIMIT 1
        ) cancellation ON TRUE
        WHERE b.worker_id = $1
        ORDER BY b.scheduled_date DESC, b.created_at DESC
      `,
      [workerId],
    ),
    pool.query(
      `
        SELECT b.id AS "bookingId", b.scheduled_date AS date,
          b.start_time AS "startTime", b.end_time AS "endTime",
          b.status, b.job_id AS "jobId", j.title AS "jobTitle",
          COALESCE(
            b.start_time = TIME '00:00:00'
              AND b.end_time >= TIME '23:59:59',
            FALSE
          ) AS "isFullyBooked"
        FROM bookings b
        LEFT JOIN jobs j ON j.id = b.job_id
        WHERE b.worker_id = $1
          AND b.status <> 'CANCELLED'
        ORDER BY b.scheduled_date ASC, b.start_time ASC NULLS FIRST
      `,
      [workerId],
    ),
    pool.query(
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
    ),
  ]);

  return {
    ...worker,
    categories: categoriesResult.rows,
    experiences: experiencesResult.rows,
    education: educationResult.rows,
    portfolio: portfolioResult.rows,
    reviews: reviewsResult.rows,
    jobRequests: requestsResult.rows,
    bookings: bookingsResult.rows,
    bookingDates: bookingDatesResult.rows,
    availability: availabilityResult.rows,
  };
};

const listAdminJobs = async () => {
  const result = await pool.query(`
    SELECT j.id, j.customer_id AS "customerId", j.title, j.description,
      j.category_id AS "categoryId", c.name_en AS "categoryNameEn",
      c.name_si AS "categoryNameSi", c.slug AS "categorySlug",
      j.district, j.city, j.venue, j.budget,
      j.preferred_date AS "preferredDate",
      j.status, j.approved_by AS "approvedBy", j.approved_at AS "approvedAt",
      j.rejection_reason AS "rejectionReason",
      j.created_at AS "createdAt", j.updated_at AS "updatedAt",
      json_build_object(
        'id', customer.id,
        'name', customer.name,
        'email', customer.email,
        'avatarPath', customer.avatar_path
      ) AS customer,
      COALESCE(
        (
          SELECT json_agg(
            json_build_object(
              'id', ji.id,
              'storagePath', ji.storage_path,
              'originalFilename', ji.original_filename,
              'mimeType', ji.mime_type,
              'fileSize', ji.file_size,
              'sortOrder', ji.sort_order,
              'createdAt', ji.created_at
            ) ORDER BY ji.sort_order, ji.created_at
          )
          FROM job_images ji
          WHERE ji.job_id = j.id
        ),
        '[]'::json
      ) AS images
    FROM jobs j
    JOIN categories c ON c.id = j.category_id
    JOIN users customer ON customer.id = j.customer_id
      AND customer.role = 'CUSTOMER'
    ORDER BY j.created_at DESC
  `);

  return result.rows;
};

const ADMIN_BOOKING_SELECT = `
  SELECT b.id, b.job_id AS "jobId", j.title AS "jobTitle",
    b.customer_id AS "customerId", customer.name AS "customerName",
    customer.email AS "customerEmail", customer.phone AS "customerPhone",
    b.worker_id AS "workerId", worker.name AS "workerName",
    worker.email AS "workerEmail", worker.phone AS "workerPhone",
    b.budget, j.budget AS "jobBudget",
    b.scheduled_date AS "scheduledDate", b.start_time AS "startTime",
    b.end_time AS "endTime", b.description, b.status,
    b.confirmed_at AS "confirmedAt", b.created_at AS "createdAt",
    b.updated_at AS "updatedAt",
    CASE WHEN cancellation.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', cancellation.id,
      'cancelledBy', cancellation.cancelled_by,
      'cancelledByRole', cancellation.cancelled_by_role,
      'reason', cancellation.reason,
      'cancelledAt', cancellation.created_at
    ) END AS cancellation,
    CASE WHEN r.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', r.id, 'rating', r.rating, 'comment', r.comment,
      'createdAt', r.created_at, 'updatedAt', r.updated_at
    ) END AS review
  FROM bookings b
  LEFT JOIN jobs j ON j.id = b.job_id
  JOIN users customer ON customer.id = b.customer_id
  JOIN users worker ON worker.id = b.worker_id
  LEFT JOIN reviews r ON r.booking_id = b.id
    OR (r.booking_id IS NULL AND r.job_id = b.job_id
      AND r.customer_id = b.customer_id AND r.worker_id = b.worker_id)
  LEFT JOIN LATERAL (
    SELECT c.id, c.cancelled_by, c.cancelled_by_role, c.reason, c.created_at
    FROM cancellations c
    WHERE c.booking_id = b.id
    ORDER BY c.created_at DESC
    LIMIT 1
  ) cancellation ON TRUE
`;

const listAdminBookings = async () => {
  const result = await pool.query(
    `${ADMIN_BOOKING_SELECT}
     ORDER BY b.scheduled_date DESC, b.created_at DESC`,
  );
  return result.rows;
};

const getAdminBooking = async (bookingId) => {
  const result = await pool.query(
    `${ADMIN_BOOKING_SELECT}
     WHERE b.id = $1`,
    [bookingId],
  );
  return result.rows[0] || null;
};

const updateAdminBooking = async (bookingId, payload) => {
  const columns = {
    scheduledDate: "scheduled_date",
    startTime: "start_time",
    endTime: "end_time",
    description: "description",
    budget: "budget",
  };
  const fields = Object.entries(payload);
  const assignments = fields.map(
    ([field], index) => `${columns[field]} = $${index + 1}`,
  );
  const values = fields.map(([, value]) => value);
  values.push(bookingId);
  const result = await pool.query(
    `UPDATE bookings
     SET ${assignments.join(", ")}, updated_at = NOW()
     WHERE id = $${values.length}
     RETURNING id`,
    values,
  );
  return result.rows[0] ? getAdminBooking(bookingId) : null;
};

const deleteAdminBooking = async (bookingId) => {
  const result = await pool.query(
    `DELETE FROM bookings b
     WHERE b.id = $1
       AND b.status IN ('PENDING_CONFIRMATION', 'CANCELLED')
       AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.booking_id = b.id)
       AND NOT EXISTS (SELECT 1 FROM cancellations c WHERE c.booking_id = b.id)
     RETURNING b.id`,
    [bookingId],
  );
  if (result.rows[0]) return result.rows[0];

  const existingResult = await pool.query(
    `SELECT id, status FROM bookings WHERE id = $1`,
    [bookingId],
  );
  if (!existingResult.rows[0]) return null;
  const error = new Error(
    "Only bookings without reviews or cancellations in PENDING_CONFIRMATION or CANCELLED status can be deleted",
  );
  error.code = "BOOKING_NOT_DELETABLE";
  throw error;
};

const ADMIN_REVIEW_SELECT = `
  SELECT r.id, r.job_id AS "jobId", r.booking_id AS "bookingId",
    r.customer_id AS "customerId", customer.name AS "customerName",
    customer.email AS "customerEmail", r.worker_id AS "workerId",
    worker.name AS "workerName", j.title AS "jobTitle",
    r.rating, r.comment, r.created_at AS "createdAt",
    r.updated_at AS "updatedAt"
  FROM reviews r
  JOIN users customer ON customer.id = r.customer_id
  JOIN users worker ON worker.id = r.worker_id
  LEFT JOIN jobs j ON j.id = r.job_id
`;

const listAdminReviews = async () => {
  const result = await pool.query(
    `${ADMIN_REVIEW_SELECT} ORDER BY r.created_at DESC`,
  );
  return result.rows;
};

const getAdminReview = async (reviewId) => {
  const result = await pool.query(
    `${ADMIN_REVIEW_SELECT} WHERE r.id = $1`,
    [reviewId],
  );
  return result.rows[0] || null;
};

const refreshWorkerRating = async (client, workerId) => {
  await client.query(
    `
      UPDATE worker_profiles wp
      SET review_count = stats.review_count,
        average_rating = stats.average_rating,
        updated_at = NOW()
      FROM (
        SELECT COUNT(*)::INTEGER AS review_count,
          ROUND(AVG(rating)::NUMERIC, 2) AS average_rating
        FROM reviews
        WHERE worker_id = $1
      ) stats
      WHERE wp.user_id = $1
    `,
    [workerId],
  );
};

const updateAdminReview = async (reviewId, payload) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const fields = Object.entries(payload);
    const assignments = fields.map(
      ([field], index) => `${field} = $${index + 1}`,
    );
    const values = fields.map(([, value]) => value);
    values.push(reviewId);
    const result = await client.query(
      `UPDATE reviews
       SET ${assignments.join(", ")}, updated_at = NOW()
       WHERE id = $${values.length}
       RETURNING worker_id`,
      values,
    );
    if (!result.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }
    await refreshWorkerRating(client, result.rows[0].worker_id);
    await client.query("COMMIT");
    return getAdminReview(reviewId);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

const deleteAdminReview = async (reviewId) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `DELETE FROM reviews WHERE id = $1 RETURNING worker_id`,
      [reviewId],
    );
    if (!result.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }
    await refreshWorkerRating(client, result.rows[0].worker_id);
    await client.query("COMMIT");
    return { id: reviewId };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

const updateAdminUser = async (userId, payload) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const userResult = await client.query(
      `SELECT id, role FROM users WHERE id = $1 AND role IN ('CUSTOMER', 'WORKER') FOR UPDATE`,
      [userId],
    );
    const user = userResult.rows[0];
    if (!user) {
      await client.query("ROLLBACK");
      return null;
    }

    const workerOnlyFields = ["bio", "experienceYears", "educationSummary"];
    const customerOnlyFields = ["address"];
    const disallowedFields =
      user.role === "WORKER" ? customerOnlyFields : workerOnlyFields;
    if (
      Object.keys(payload).some((field) => disallowedFields.includes(field))
    ) {
      const error = new Error(
        `Profile fields do not match the ${user.role} account`,
      );
      error.code = "PROFILE_FIELDS_NOT_ALLOWED";
      throw error;
    }

    const userColumns = {
      name: "name",
      email: "email",
      phone: "phone",
      preferredLanguage: "preferred_language",
      isActive: "is_active",
    };
    const accountFields = Object.entries(userColumns).filter(
      ([field]) => payload[field] !== undefined,
    );
    if (accountFields.length > 0) {
      const values = accountFields.map(([field]) => payload[field]);
      values.push(userId);
      const assignments = accountFields.map(
        ([, column], index) => `${column} = $${index + 1}`,
      );
      await client.query(
        `UPDATE users SET ${assignments.join(", ")}, updated_at = NOW() WHERE id = $${values.length}`,
        values,
      );
    }

    const profileColumns = {
      district: "district",
      city: "city",
      venue: "venue",
      ...(user.role === "CUSTOMER"
        ? { address: "address" }
        : {
            bio: "bio",
            experienceYears: "experience_years",
            educationSummary: "education_summary",
          }),
    };
    const profileFields = Object.entries(profileColumns).filter(
      ([field]) => payload[field] !== undefined,
    );
    if (profileFields.length > 0) {
      const columns = profileFields.map(([, column]) => column);
      const values = [
        userId,
        ...profileFields.map(([field]) => payload[field]),
      ];
      const placeholders = profileFields.map((_, index) => `$${index + 2}`);
      const assignments = profileFields.map(
        ([, column]) => `${column} = EXCLUDED.${column}`,
      );
      await client.query(
        `
          INSERT INTO ${user.role === "CUSTOMER" ? "customer_profiles" : "worker_profiles"}
            (user_id, ${columns.join(", ")})
          VALUES ($1, ${placeholders.join(", ")})
          ON CONFLICT (user_id) DO UPDATE
          SET ${assignments.join(", ")}, updated_at = NOW()
        `,
        values,
      );
    }

    const updatedResult = await client.query(
      `${ADMIN_USER_SELECT} WHERE u.id = $1`,
      [userId],
    );
    await client.query("COMMIT");
    return updatedResult.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

const approveCustomerJob = async (jobId, adminId, { decision, reason }) => {
  const approved = decision === "APPROVE";
  const result = await pool.query(
    `
      UPDATE jobs
      SET status = $1,
        approved_by = $2,
        approved_at = CASE WHEN $3 THEN NOW() ELSE NULL END,
        rejection_reason = CASE WHEN $3 THEN NULL ELSE $4 END,
        updated_at = NOW()
      WHERE id = $5 AND status = 'PENDING_APPROVAL'
      RETURNING id, customer_id AS "customerId", title, status
    `,
    [approved ? "OPEN" : "REJECTED", adminId, approved, reason, jobId],
  );
  if (result.rows[0]) return result.rows[0];

  const existingResult = await pool.query(
    `SELECT id, status FROM jobs WHERE id = $1`,
    [jobId],
  );
  return existingResult.rowCount === 0
    ? null
    : { error: "JOB_NOT_PENDING", status: existingResult.rows[0].status };
};

const approveWorkerProfile = async (
  workerId,
  adminId,
  { decision, reason },
) => {
  const approved = decision === "APPROVE";
  const result = await pool.query(
    `
      UPDATE worker_profiles wp
      SET approval_status = $1,
        approved_by = $2,
        approved_at = CASE WHEN $3 THEN NOW() ELSE NULL END,
        approval_reason = $4,
        updated_at = NOW()
      FROM users u
      WHERE wp.user_id = $5 AND u.id = wp.user_id
        AND u.role = 'WORKER' AND wp.approval_status = 'PENDING'
      RETURNING wp.user_id AS "workerId", wp.approval_status AS "approvalStatus"
    `,
    [approved ? "APPROVED" : "REJECTED", adminId, approved, reason, workerId],
  );
  if (result.rows[0]) return result.rows[0];

  const existingResult = await pool.query(
    `SELECT wp.user_id, wp.approval_status FROM worker_profiles wp JOIN users u ON u.id = wp.user_id WHERE wp.user_id = $1 AND u.role = 'WORKER'`,
    [workerId],
  );
  return existingResult.rowCount === 0
    ? null
    : {
        error: "WORKER_NOT_PENDING",
        approvalStatus: existingResult.rows[0].approval_status,
      };
};

const approveJobAndNotify = async (jobId, adminId, payload) => {
  const result = await approveCustomerJob(jobId, adminId, payload);
  if (result && !result.error) {
    const approved = payload.decision === "APPROVE";
    await notifyUser({
      userId: result.customerId,
      type: approved ? "JOB_APPROVED" : "JOB_REJECTED",
      title: approved ? "Job approved" : "Job not approved",
      message: approved
        ? `Your job "${result.title}" is now open for worker requests.`
        : `Your job "${result.title}" was not approved${payload.reason ? `: ${payload.reason}` : "."}`,
      data: { jobId: result.id, status: result.status },
    });
  }
  return result;
};

const approveWorkerAndNotify = async (workerId, adminId, payload) => {
  const result = await approveWorkerProfile(workerId, adminId, payload);
  if (result && !result.error) {
    const approved = payload.decision === "APPROVE";
    await notifyUser({
      userId: result.workerId,
      type: approved ? "WORKER_APPROVED" : "WORKER_REJECTED",
      title: approved
        ? "Worker profile approved"
        : "Worker profile not approved",
      message: approved
        ? "Your worker profile is approved and can now be discovered by customers."
        : `Your worker profile was not approved${payload.reason ? `: ${payload.reason}` : "."}`,
      data: {
        workerId: result.workerId,
        approvalStatus: result.approvalStatus,
      },
    });
  }
  return result;
};

module.exports = {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  listAdminUsers,
  getAdminCustomerById,
  getAdminJobById,
  getAdminWorkerById,
  listAdminJobs,
  listAdminBookings,
  getAdminBooking,
  updateAdminBooking,
  deleteAdminBooking,
  listAdminReviews,
  getAdminReview,
  updateAdminReview,
  deleteAdminReview,
  updateAdminUser,
  approveJobAndNotify,
  approveWorkerAndNotify,
};
