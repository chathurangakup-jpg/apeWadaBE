const {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  listAdminUsers,
  getAdminCustomerById,
  getAdminJobById,
  getAdminWorkerById,
  listAdminJobs,
  updateAdminUser,
  listAdminBookings,
  getAdminBooking,
  updateAdminBooking,
  deleteAdminBooking,
  listAdminReviews,
  getAdminReview,
  updateAdminReview,
  deleteAdminReview,
} = require("../services/admin.services");
const {
  validateCategoryId,
  validateCategoryPayload,
  validateAdminEntityId,
  validateApprovalPayload,
  validateAdminUsersQuery,
  validateAdminUserPayload,
  validateAdminBookingPayload,
  validateAdminReviewPayload,
} = require("../validators/admin.validator");
const {
  approveJobAndNotify,
  approveWorkerAndNotify,
} = require("../services/admin.services");

const getCategories = async (req, res) => {
  try {
    const categories = await listCategories();
    return res.status(200).json({
      success: true,
      data: { categories },
    });
  } catch (error) {
    console.error("List categories error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load categories",
    });
  }
};

const postCategory = async (req, res) => {
  try {
    const payload = validateCategoryPayload(req.body);
    const category = await createCategory(payload);
    return res.status(201).json({
      success: true,
      message: "Category created successfully",
      data: { category },
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "A category with this English name or slug already exists",
      });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({ success: false, message: error.message });
    }

    console.error("Create category error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create category",
    });
  }
};

const patchCategory = async (req, res) => {
  try {
    const id = validateCategoryId(req.params.id);
    const payload = validateCategoryPayload(req.body, true);
    const category = await updateCategory(id, payload);

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Category updated successfully",
      data: { category },
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "A category with this English name or slug already exists",
      });
    }

    if (error.message === "INVALID_CATEGORY_ID") {
      return res.status(400).json({
        success: false,
        message: "A valid category ID is required",
      });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({ success: false, message: error.message });
    }

    console.error("Update category error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update category",
    });
  }
};

const deleteCategoryHandler = async (req, res) => {
  try {
    const id = validateCategoryId(req.params.id);
    const category = await deleteCategory(id);

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Category deleted successfully",
    });
  } catch (error) {
    if (error.code === "23503") {
      return res.status(409).json({
        success: false,
        message: "Category cannot be deleted because it is in use",
      });
    }

    if (error.message === "INVALID_CATEGORY_ID") {
      return res.status(400).json({
        success: false,
        message: "A valid category ID is required",
      });
    }

    console.error("Delete category error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to delete category",
    });
  }
};

const patchJobApproval = async (req, res) => {
  try {
    const jobId = validateAdminEntityId(req.params.jobId, "jobId");
    const payload = validateApprovalPayload(req.body);
    const result = await approveJobAndNotify(jobId, req.user.sub, payload);
    if (!result) {
      return res.status(404).json({ success: false, message: "Job not found" });
    }
    if (result.error === "JOB_NOT_PENDING") {
      return res.status(409).json({
        success: false,
        message: `Job is already ${result.status}`,
      });
    }
    return res.status(200).json({
      success: true,
      message: payload.decision === "APPROVE" ? "Job approved" : "Job rejected",
      data: { job: result },
    });
  } catch (error) {
    return handleApprovalError(error, res, "Failed to update job approval");
  }
};

const patchWorkerApproval = async (req, res) => {
  try {
    const workerId = validateAdminEntityId(req.params.workerId, "workerId");
    const payload = validateApprovalPayload(req.body);
    const result = await approveWorkerAndNotify(
      workerId,
      req.user.sub,
      payload,
    );
    if (!result) {
      return res
        .status(404)
        .json({ success: false, message: "Worker not found" });
    }
    if (result.error === "WORKER_NOT_PENDING") {
      return res.status(409).json({
        success: false,
        message: `Worker profile is already ${result.approvalStatus}`,
      });
    }
    return res.status(200).json({
      success: true,
      message:
        payload.decision === "APPROVE"
          ? "Worker profile approved"
          : "Worker profile rejected",
      data: { worker: result },
    });
  } catch (error) {
    return handleApprovalError(error, res, "Failed to update worker approval");
  }
};

const getUsers = async (req, res) => {
  try {
    const role = validateAdminUsersQuery(req.query);
    const users = await listAdminUsers(role);
    return res.status(200).json({ success: true, data: { users } });
  } catch (error) {
    if (error.name === "ValidationError") {
      return res.status(400).json({ success: false, message: error.message });
    }
    console.error("List admin users error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load users",
    });
  }
};

const getWorkers = async (_req, res) => {
  try {
    const workers = await listAdminUsers("WORKER");
    return res.status(200).json({ success: true, data: { workers } });
  } catch (error) {
    console.error("List admin workers error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load workers",
    });
  }
};

const getCustomerDetails = async (req, res) => {
  try {
    const customerId = validateAdminEntityId(
      req.params.customerId,
      "customerId",
    );
    const customer = await getAdminCustomerById(customerId);
    if (!customer) {
      return res
        .status(404)
        .json({ success: false, message: "Customer not found" });
    }
    return res.status(200).json({ success: true, data: { customer } });
  } catch (error) {
    return handleAdminManagementError(
      error,
      res,
      "Failed to load customer details",
    );
  }
};

const getWorkerDetails = async (req, res) => {
  try {
    const workerId = validateAdminEntityId(req.params.workerId, "workerId");
    const worker = await getAdminWorkerById(workerId);

    if (!worker) {
      return res.status(404).json({
        success: false,
        message: "Worker not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: { worker },
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      return res.status(400).json({ success: false, message: error.message });
    }

    console.error("Get admin worker details error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load worker details",
    });
  }
};

const getJobDetails = async (req, res) => {
  try {
    const jobId = validateAdminEntityId(req.params.jobId, "jobId");
    const job = await getAdminJobById(jobId);
    if (!job) {
      return res.status(404).json({ success: false, message: "Job not found" });
    }
    return res.status(200).json({ success: true, data: { job } });
  } catch (error) {
    return handleAdminManagementError(error, res, "Failed to load job details");
  }
};

const getAllJobs = async (_req, res) => {
  try {
    const jobs = await listAdminJobs();
    return res.status(200).json({ success: true, data: { jobs } });
  } catch (error) {
    console.error("List admin jobs error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load jobs",
    });
  }
};

const patchUser = async (req, res) => {
  try {
    const userId = validateAdminEntityId(req.params.userId, "userId");
    const payload = validateAdminUserPayload(req.body);
    const user = await updateAdminUser(userId, payload);
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }
    return res.status(200).json({
      success: true,
      message: "User details updated successfully",
      data: { user },
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      return res.status(400).json({ success: false, message: error.message });
    }
    if (error.code === "PROFILE_FIELDS_NOT_ALLOWED") {
      return res.status(400).json({ success: false, message: error.message });
    }
    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "Email or phone number is already in use",
      });
    }
    console.error("Update admin user error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update user details",
    });
  }
};

const getBookings = async (_req, res) => {
  try {
    const bookings = await listAdminBookings();
    return res.status(200).json({ success: true, data: { bookings } });
  } catch (error) {
    console.error("List admin bookings error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load bookings",
    });
  }
};

const getBooking = async (req, res) => {
  try {
    const bookingId = validateAdminEntityId(req.params.bookingId, "bookingId");
    const booking = await getAdminBooking(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found" });
    }
    return res.status(200).json({ success: true, data: { booking } });
  } catch (error) {
    return handleAdminManagementError(error, res, "Failed to load booking");
  }
};

const patchBooking = async (req, res) => {
  try {
    const bookingId = validateAdminEntityId(req.params.bookingId, "bookingId");
    const payload = validateAdminBookingPayload(req.body);
    const booking = await updateAdminBooking(bookingId, payload);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found" });
    }
    return res.status(200).json({
      success: true,
      message: "Booking updated successfully",
      data: { booking },
    });
  } catch (error) {
    return handleAdminManagementError(error, res, "Failed to update booking");
  }
};

const deleteBooking = async (req, res) => {
  try {
    const bookingId = validateAdminEntityId(req.params.bookingId, "bookingId");
    const booking = await deleteAdminBooking(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found" });
    }
    return res.status(200).json({
      success: true,
      message: "Booking deleted successfully",
    });
  } catch (error) {
    if (error.code === "BOOKING_NOT_DELETABLE") {
      return res.status(409).json({ success: false, message: error.message });
    }
    return handleAdminManagementError(error, res, "Failed to delete booking");
  }
};

const getReviews = async (_req, res) => {
  try {
    const reviews = await listAdminReviews();
    return res.status(200).json({ success: true, data: { reviews } });
  } catch (error) {
    console.error("List admin reviews error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load reviews",
    });
  }
};

const getReview = async (req, res) => {
  try {
    const reviewId = validateAdminEntityId(req.params.reviewId, "reviewId");
    const review = await getAdminReview(reviewId);
    if (!review) {
      return res.status(404).json({ success: false, message: "Review not found" });
    }
    return res.status(200).json({ success: true, data: { review } });
  } catch (error) {
    return handleAdminManagementError(error, res, "Failed to load review");
  }
};

const patchReview = async (req, res) => {
  try {
    const reviewId = validateAdminEntityId(req.params.reviewId, "reviewId");
    const payload = validateAdminReviewPayload(req.body);
    const review = await updateAdminReview(reviewId, payload);
    if (!review) {
      return res.status(404).json({ success: false, message: "Review not found" });
    }
    return res.status(200).json({
      success: true,
      message: "Review updated successfully",
      data: { review },
    });
  } catch (error) {
    return handleAdminManagementError(error, res, "Failed to update review");
  }
};

const deleteReview = async (req, res) => {
  try {
    const reviewId = validateAdminEntityId(req.params.reviewId, "reviewId");
    const review = await deleteAdminReview(reviewId);
    if (!review) {
      return res.status(404).json({ success: false, message: "Review not found" });
    }
    return res.status(200).json({
      success: true,
      message: "Review deleted successfully",
    });
  } catch (error) {
    return handleAdminManagementError(error, res, "Failed to delete review");
  }
};

const handleApprovalError = (error, res, fallbackMessage) => {
  if (error.name === "ValidationError") {
    return res.status(400).json({ success: false, message: error.message });
  }
  console.error(`${fallbackMessage}:`, error);
  return res.status(500).json({ success: false, message: fallbackMessage });
};

const handleAdminManagementError = (error, res, fallbackMessage) => {
  if (error.name === "ValidationError") {
    return res.status(400).json({ success: false, message: error.message });
  }
  if (error.code === "23514") {
    return res.status(400).json({
      success: false,
      message: "The booking data violates a database constraint",
    });
  }
  console.error(`${fallbackMessage}:`, error);
  return res.status(500).json({ success: false, message: fallbackMessage });
};

module.exports = {
  getCategories,
  postCategory,
  patchCategory,
  deleteCategory: deleteCategoryHandler,
  patchJobApproval,
  patchWorkerApproval,
  getUsers,
  getWorkers,
  getCustomerDetails,
  getWorkerDetails,
  getJobDetails,
  getAllJobs,
  patchUser,
  getBookings,
  getBooking,
  patchBooking,
  deleteBooking,
  getReviews,
  getReview,
  patchReview,
  deleteReview,
};
