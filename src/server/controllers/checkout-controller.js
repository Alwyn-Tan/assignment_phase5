const { parseCheckoutPayload, parseCheckoutSessionStatusQuery } = require("../validators/checkout-validator");
const checkoutService = require("../services/checkout-service");

async function createCheckoutSession(req, res) {
  const { items } = parseCheckoutPayload(req.body);
  const result = await checkoutService.createCheckoutSession({
    items,
    user: req.auth.user,
  });
  res.status(201).json(result);
}

async function handleStripeWebhook(req, res) {
  const signature = typeof req.headers["stripe-signature"] === "string"
    ? req.headers["stripe-signature"]
    : "";
  const result = await checkoutService.handleStripeWebhook(req.body, signature);
  res.json(result);
}

async function listRecentOrders(req, res) {
  const orders = await checkoutService.listRecentOrdersForUser(req.auth.user.userid);
  res.json(orders);
}

async function listAdminOrders(req, res) {
  const orders = await checkoutService.listAdminOrdersWithItems();
  res.json(orders);
}

async function getCheckoutSessionStatus(req, res) {
  const { sessionId } = parseCheckoutSessionStatusQuery(req.query);
  const order = await checkoutService.getCheckoutSessionStatus(sessionId, req.auth.user.userid);
  res.json(order);
}

module.exports = {
  createCheckoutSession,
  handleStripeWebhook,
  listRecentOrders,
  listAdminOrders,
  getCheckoutSessionStatus,
};
