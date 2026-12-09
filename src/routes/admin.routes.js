const express = require("express");
const { auth } = require("../middleware/auth");
const {
  getCategories,
  postCategory,
  patchCategory,
  deleteCategory,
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
} = require("../controllers/admin.controller");

const router = express.Router();

const requireAdmin = (req, res, next) => {
  if (req.user?.role !== "ADMIN") {
    return res.status(403).json({
      success: false,
      message: "Admin access is required",
    });
  }

  return next();
};

router.use(auth, requireAdmin);
router.get("/categories", getCategories);
router.post("/categories", postCategory);
router.patch("/categories/:id", patchCategory);
router.delete("/categories/:id", deleteCategory);
router.patch("/jobs/:jobId/approval", patchJobApproval);
router.patch("/workers/:workerId/approval", patchWorkerApproval);
router.get("/users", getUsers);
router.get("/customers/:customerId", getCustomerDetails);
router.get("/workers", getWorkers);
router.get("/workers/:workerId", getWorkerDetails);
router.get("/jobs/:jobId", getJobDetails);
router.get("/getAllJobs", getAllJobs);
router.patch("/users/:userId", patchUser);
router.get("/bookings", getBookings);
router.get("/bookings/:bookingId", getBooking);
router.patch("/bookings/:bookingId", patchBooking);
router.delete("/bookings/:bookingId", deleteBooking);
router.get("/reviews", getReviews);
router.get("/reviews/:reviewId", getReview);
router.patch("/reviews/:reviewId", patchReview);
router.delete("/reviews/:reviewId", deleteReview);

module.exports = router;
