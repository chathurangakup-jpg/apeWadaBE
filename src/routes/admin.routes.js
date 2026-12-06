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
  getAllJobs,
  patchUser,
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
router.get("/getAllJobs", getAllJobs);
router.patch("/users/:userId", patchUser);

module.exports = router;
