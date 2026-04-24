const express = require("express");

const { asyncHandler } = require("../http");
const { requireAuthenticatedApi, requireAdminApi } = require("../middleware/auth");
const { requireCsrf } = require("../middleware/csrf");
const {
  createCheckoutSession,
  handleStripeWebhook,
  listRecentOrders,
  listAdminOrders,
  getCheckoutSessionStatus,
} = require("../controllers/checkout-controller");

function createCheckoutRouter() {
  const router = express.Router();

  router.post("/checkout/session", requireAuthenticatedApi, requireCsrf, asyncHandler(createCheckoutSession));
  router.get("/checkout/session-status", requireAuthenticatedApi, asyncHandler(getCheckoutSessionStatus));
  router.get("/orders/recent", requireAuthenticatedApi, asyncHandler(listRecentOrders));
  router.get("/admin/orders", requireAdminApi, asyncHandler(listAdminOrders));

  return router;
}

function createStripeWebhookRouter() {
  const router = express.Router();
  router.post(
    "/webhook",
    express.raw({ type: "application/json" }),
    asyncHandler(handleStripeWebhook)
  );
  return router;
}

module.exports = {
  createCheckoutRouter,
  createStripeWebhookRouter,
};
