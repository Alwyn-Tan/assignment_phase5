const express = require("express");

const { asyncHandler } = require("../http");
const { requireAuthenticatedApi } = require("../middleware/auth");
const { requireCsrf } = require("../middleware/csrf");
const {
  getCurrentUser,
  register,
  login,
  logout,
  updatePassword,
} = require("../controllers/auth-controller");

function createAuthRouter() {
  const router = express.Router();

  router.get("/me", asyncHandler(getCurrentUser));
  router.post("/register", requireCsrf, asyncHandler(register));
  router.post("/login", requireCsrf, asyncHandler(login));
  router.post("/logout", requireCsrf, asyncHandler(logout));
  router.post("/change-password", requireAuthenticatedApi, requireCsrf, asyncHandler(updatePassword));

  return router;
}

module.exports = {
  createAuthRouter,
};
